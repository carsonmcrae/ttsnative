# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Send writing requests to an independently installed, offline llama-server.

Scope: Local process and GGUF identity, fixed loopback transport, and native chat responses.
Does NOT belong: Installing a runtime, obtaining weights, or authorizing application actions.
"""

from __future__ import annotations

import hashlib
import json
import re
import shutil
import stat
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from threading import Event
from typing import Any

import httpx
import psutil

from ltts.errors import AppError, EngineUnavailableError
from ltts.local_model import LocalModel, LocalRuntime, ModelCanceledError, ModelReply, ModelRequest

LLAMA_CPP_ORIGIN = "http://127.0.0.1:8080"
_HOST = "127.0.0.1"
_PORT = 8080
_MAX_WIRE_BYTES = 2 * 1024 * 1024
_MAX_REPLY = 8_000
_VERSION = re.compile(r"b\d+-[a-zA-Z\d]{1,40}", re.ASCII)
_EXECUTABLES = {"llama-server", "llama-server.exe"}
_SWITCHES = {"--offline", "--jinja", "--no-ui", "--no-webui"}
_VALUE_FLAGS = {
    "-m": "--model",
    "--model": "--model",
    "-a": "--alias",
    "--alias": "--alias",
    "--host": "--host",
    "--port": "--port",
    "-c": "--ctx-size",
    "--ctx-size": "--ctx-size",
    "-t": "--threads",
    "--threads": "--threads",
    "-tb": "--threads-batch",
    "--threads-batch": "--threads-batch",
    "-ngl": "--gpu-layers",
    "--gpu-layers": "--gpu-layers",
    "--n-gpu-layers": "--gpu-layers",
    "-np": "--parallel",
    "--parallel": "--parallel",
}


def connect() -> httpx.Client:
    return httpx.Client(base_url=LLAMA_CPP_ORIGIN, trust_env=False, follow_redirects=False, timeout=120.0)


def _unavailable(message: str, code: str = "assistant_unavailable") -> EngineUnavailableError:
    return EngineUnavailableError(message, code=code)


def _unsafe() -> EngineUnavailableError:
    return _unavailable(
        "Use a directly running llama-server in offline mode on 127.0.0.1:8080.",
        "assistant_network_exposed",
    )


def _unsupported() -> EngineUnavailableError:
    return _unavailable(
        "Start a supported llama-server with one local GGUF chat model.",
        "assistant_needs_update",
    )


def _stopped() -> EngineUnavailableError:
    return _unavailable("Start llama-server on this computer and try again.", "assistant_runtime_unreachable")


def _launch_options(arguments: list[str]) -> dict[str, str]:
    # A direct launch excludes routers, remote devices, tunnels, and server-side tools.
    options: dict[str, str] = {}
    remaining = iter(arguments)
    for flag in remaining:
        if flag in _SWITCHES:
            options[flag] = ""
            continue
        key = _VALUE_FLAGS.get(flag)
        value = next(remaining, "")
        if key is None or key in options or not value or value.startswith("--"):
            raise _unsafe()
        options[key] = value
    return options


def _gguf(value: object) -> Path:
    if not isinstance(value, str) or not value or value.startswith(("//", "\\")):
        raise _unsupported()
    file = Path(value)
    if not file.is_absolute() or file.suffix.lower() != ".gguf":
        raise _unsupported()
    try:
        resolved = file.resolve(strict=True)
        if resolved.drive.startswith("\\") or not stat.S_ISREG(resolved.stat().st_mode):
            raise _unsupported()
        with resolved.open("rb") as stream:
            if stream.read(4) != b"GGUF":
                raise _unsupported()
    except (OSError, RuntimeError, ValueError):
        raise _unsupported() from None
    return resolved


@dataclass(frozen=True, slots=True)
class _NativeServer:
    pid: int
    started: float
    model: Path
    alias: str | None


def _listener_pid() -> int:
    try:
        rows = [
            (row.laddr.ip, row.pid)
            for row in psutil.net_connections(kind="inet")
            if row.status == psutil.CONN_LISTEN and row.laddr and row.laddr.port == _PORT
        ]
    except (OSError, psutil.Error, ValueError, NotImplementedError):
        raise _unsafe() from None
    if not rows:
        raise _stopped()
    address, pid = rows[0]
    if len(rows) != 1 or address != _HOST or pid is None:
        raise _unsafe()
    return pid


def _native_server() -> _NativeServer:
    pid = _listener_pid()
    try:
        process = psutil.Process(pid)
        executable = Path(process.exe()).name.casefold()
        arguments = process.cmdline()[1:]
        environment = process.environ()
        started = process.create_time()
    except (OSError, psutil.Error, ValueError, NotImplementedError):
        raise _unsafe() from None
    if executable not in _EXECUTABLES or any(
        value and name.upper().startswith(("LLAMA_ARG_", "GGML_RPC", "LLAMA_CONNECT"))
        for name, value in environment.items()
    ):
        raise _unsafe()
    options = _launch_options(arguments)
    if (
        "--offline" not in options
        or options.get("--host", _HOST) != _HOST
        or options.get("--port", str(_PORT)) != str(_PORT)
    ):
        raise _unsafe()
    return _NativeServer(pid, started, _gguf(options.get("--model")), options.get("--alias"))


@contextmanager
def _response(client: httpx.Client, path: str, payload: dict[str, Any] | None = None) -> Iterator[httpx.Response]:
    try:
        with client.stream(
            "GET" if payload is None else "POST",
            LLAMA_CPP_ORIGIN + path,
            json=payload,
            timeout=5.0 if payload is None else 120.0,
            follow_redirects=False,
        ) as response:
            response.raise_for_status()
            yield response
    except httpx.TimeoutException:
        raise _unavailable("llama-server took too long to respond.") from None
    except httpx.HTTPStatusError:
        if payload is None:
            raise _unsupported() from None
        raise _unavailable("llama-server could not complete the writing request.") from None
    except httpx.RequestError:
        raise _stopped() from None


def _check_canceled(cancel: Event | None) -> None:
    if cancel is not None and cancel.is_set():
        raise ModelCanceledError()


def _chunks(response: httpx.Response, cancel: Event | None) -> Iterator[bytes]:
    total = 0
    for chunk in response.iter_bytes(chunk_size=None):
        _check_canceled(cancel)
        total += len(chunk)
        if total > _MAX_WIRE_BYTES:
            raise _unavailable("llama-server sent too much response data.")
        yield chunk


def _dict(values: object) -> dict[str, Any]:
    if not isinstance(values, dict):
        raise _unsupported()
    return values


def _decode(raw: bytes) -> dict[str, Any]:
    try:
        return _dict(json.loads(raw))
    except (ValueError, RecursionError):
        raise _unsupported() from None


def _identity(file: Path, version: str) -> tuple[str, int]:
    try:
        data = file.stat()
    except OSError:
        raise _unsupported() from None
    # This identifies a locally verified file revision without rereading gigabytes for every status poll.
    stamp = (str(file), data.st_dev, data.st_ino, data.st_size, data.st_mtime_ns, data.st_ctime_ns, version)
    return hashlib.sha256(repr(stamp).encode("utf-8")).hexdigest(), data.st_size


def _meta(client: httpx.Client, path: str) -> dict[str, Any]:
    with _response(client, path) as response:
        return _decode(b"".join(_chunks(response, None)))


def _props(client: httpx.Client, server: _NativeServer) -> tuple[str, int]:
    props = _meta(client, "/props")
    version = props.get("build_info")
    generation = _dict(props.get("default_generation_settings"))
    context = generation.get("n_ctx")
    if not isinstance(version, str) or not _VERSION.fullmatch(version) or type(context) is not int or context <= 0:
        raise _unsupported()
    if props.get("connect_code") or props.get("cors_proxy_enabled") or props.get("ui_agent"):
        raise _unsafe()
    if _gguf(props.get("model_path")) != server.model:
        raise _unsupported()
    return version, context


def _tag(client: httpx.Client, server: _NativeServer) -> str:
    raw = _meta(client, "/v1/models")
    rows = raw.get("data")
    if raw.get("object") != "list" or not isinstance(rows, list) or len(rows) != 1:
        raise _unsupported()
    entry = _dict(rows[0])
    if entry.get("object") != "model" or entry.get("owned_by") != "llamacpp" or not isinstance(entry.get("meta"), dict):
        raise _unsupported()
    architecture = entry.get("architecture")
    if architecture is not None:
        modalities = _dict(architecture).get("output_modalities")
        if not isinstance(modalities, list) or "text" not in modalities:
            raise _unsupported()
    tag = entry.get("id")
    if not isinstance(tag, str) or (tag != server.alias if server.alias else _gguf(tag) != server.model):
        raise _unsupported()
    return tag


def _describe(client: httpx.Client, server: _NativeServer) -> tuple[LocalModel, str, str]:
    version, context = _props(client, server)
    tag = _tag(client, server)
    label = server.alias or server.model.name
    if not label.isprintable() or len(label) > 160:
        raise _unsupported()
    digest, size = _identity(server.model, version)
    return (
        LocalModel(name=label, digest=digest, size_bytes=size, streaming=True, context_tokens=context),
        tag,
        version,
    )


def _messages(raw: list[dict[str, Any]]) -> list[dict[str, str]]:
    messages = []
    for turn in raw:
        role, content = turn.get("role"), turn.get("content")
        if role not in ("system", "user", "assistant") or not isinstance(content, str):
            raise AppError(
                "llama-server accepts writing messages as plain text only.", code="assistant_invalid_message"
            )
        messages.append({"role": role, "content": content})
    return messages


def _text(data: dict[str, Any], field: str) -> str:
    choices = data.get("choices")
    if not isinstance(choices, list) or len(choices) != 1:
        raise _unavailable("llama-server sent an unreadable writing reply.")
    content = _dict(_dict(choices[0]).get(field)).get("content")
    return content if isinstance(content, str) else ""


def _lines(response: httpx.Response, cancel: Event | None) -> Iterator[bytes]:
    remainder = b""
    for chunk in _chunks(response, cancel):
        lines = (remainder + chunk).split(b"\n")
        remainder = lines.pop()
        yield from lines


def _read_stream(response: httpx.Response, request: ModelRequest, on_token: Callable[[str], None]) -> str:
    reply = ""
    for line in _lines(response, request.cancel):
        if not line.startswith(b"data:"):
            continue
        payload = line[5:].strip()
        if payload == b"[DONE]":
            return reply
        data = _decode(payload)
        if data.get("choices") == [] and isinstance(data.get("usage"), dict):
            continue
        token = _text(data, "delta")[: _MAX_REPLY - len(reply)]
        if token:
            reply += token
            on_token(token)
    raise _unavailable("llama-server stopped before finishing its reply.")


def _matching(info: LocalModel, name: str, expected_digest: str | None = None) -> None:
    if info.name != name or (expected_digest is not None and info.digest != expected_digest):
        raise AppError("Verify the current local llama-server model.", code="assistant_verify_model")


class LlamaCppProvider:
    id = "llama-cpp"

    def __init__(self, connector: Callable[[], httpx.Client] = connect):
        self._connect = connector

    def status(self) -> LocalRuntime:
        try:
            server = _native_server()
            with self._connect() as client:
                model, _, version = _describe(client, server)
            return LocalRuntime(provider=self.id, state="ready", models=[model], version=version)
        except EngineUnavailableError as error:
            if error.code == "assistant_network_exposed":
                return LocalRuntime(provider=self.id, state="network_exposed")
            if error.code == "assistant_runtime_unreachable":
                return LocalRuntime(
                    provider=self.id, state="not_running" if shutil.which("llama-server") else "missing"
                )
            return LocalRuntime(provider=self.id, state="needs_update")

    def inspect(self, model: str) -> LocalModel:
        server = _native_server()
        with self._connect() as client:
            info, _, _ = _describe(client, server)
        _matching(info, model)
        return info

    def reply(self, request: ModelRequest) -> ModelReply:
        _check_canceled(request.cancel)
        if request.tools:
            raise AppError("llama-server currently supports writing only.", code="assistant_model_no_tools")
        messages = _messages(request.messages)
        server = _native_server()
        with self._connect() as client:
            info, tag, _ = _describe(client, server)
            _matching(info, request.model, request.expected_digest)
            _check_canceled(request.cancel)
            if _native_server() != server:
                raise _unsafe()
            on_token = request.on_token
            payload = {"model": tag, "messages": messages, "max_tokens": 768, "stream": on_token is not None}
            with _response(client, "/v1/chat/completions", payload) as response:
                if on_token is None:
                    data = _decode(b"".join(_chunks(response, request.cancel)))
                    return ModelReply(content=_text(data, "message")[:_MAX_REPLY].strip())
                return ModelReply(content=_read_stream(response, request, on_token).strip())
