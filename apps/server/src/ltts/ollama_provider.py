# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Run and manage local models through a separately maintained Ollama installation.

Scope: Fixed loopback transport, local-only checks, Ollama model capabilities and streamed replies.
Does NOT belong: Application tool authorization, installing the runtime, or sending files.
"""

from __future__ import annotations

import ipaddress
import json
import os
import re
import shutil
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any, cast

import httpx
import psutil

from ltts.errors import AppError, EngineUnavailableError
from ltts.local_model import LocalModel, LocalRuntime, ModelCanceledError, ModelReply, ModelRequest, ModelToolCall

OLLAMA_ORIGIN = "http://127.0.0.1:11434"
_CHAT_PATH = "/api/chat"
_MAX_RESPONSE = 2 * 1024 * 1024
_MODEL_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_./-]*(?::[A-Za-z0-9][A-Za-z0-9_.-]*)?")


def _unavailable(message: str, code: str = "assistant_unavailable") -> EngineUnavailableError:
    return EngineUnavailableError(message, code=code)


def connect() -> httpx.Client:
    return httpx.Client(base_url=OLLAMA_ORIGIN, trust_env=False, follow_redirects=False, timeout=120.0)


def installed_runtime() -> bool:
    local = os.environ.get("LOCALAPPDATA")
    return bool(shutil.which("ollama") or (local and (Path(local) / "Programs/Ollama/ollama.exe").is_file()))


def network_exposed() -> bool:
    """Require the socket table to rule out non-loopback listeners on the configured port."""
    try:
        return any(
            row.status == psutil.CONN_LISTEN
            and row.laddr
            and row.laddr.port == 11434
            and not ipaddress.ip_address(row.laddr.ip.split("%", 1)[0]).is_loopback
            for row in psutil.net_connections(kind="inet")
        )
    except (OSError, psutil.Error, ValueError):
        return True


@contextmanager
def _response(
    client: httpx.Client, method: str, path: str, payload: dict[str, Any] | None, timeout: float
) -> Iterator[httpx.Response]:
    try:
        with client.stream(method, path, json=payload, timeout=timeout) as response:
            response.raise_for_status()
            yield response
    except httpx.TimeoutException:
        raise _unavailable("Ollama took too long to respond. Try a smaller model.") from None
    except httpx.HTTPStatusError:
        if path == "/api/status":
            raise _unavailable(
                "Update Ollama to a version that reports whether cloud features are disabled.", "assistant_needs_update"
            ) from None
        raise _unavailable("Ollama could not complete this request. Check that the model is installed.") from None
    except httpx.RequestError:
        raise _unavailable("Start Ollama on this computer and try again.", "assistant_runtime_unreachable") from None


def _dict(data: bytes | bytearray) -> dict[str, Any]:
    try:
        result = json.loads(data)
    except (ValueError, RecursionError):
        raise _unavailable("Ollama returned an unreadable response.") from None
    if not isinstance(result, dict):
        raise _unavailable("Ollama returned an unreadable response.")
    return result


def _request(client: httpx.Client, method: str, path: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    with _response(client, method, path, payload, 120.0 if path == _CHAT_PATH else 5.0) as response:
        raw = bytearray()
        for chunk in response.iter_bytes(chunk_size=16_384):
            raw.extend(chunk)
            if len(raw) > _MAX_RESPONSE:
                raise _unavailable("Ollama returned more information than the assistant can read.")
    return _dict(raw)


def _events(client: httpx.Client, path: str, payload: dict[str, Any], timeout: float) -> Iterator[dict[str, Any]]:
    with _response(client, "POST", path, payload, timeout) as response:
        pending = bytearray()
        # Bound records before parsing rather than using iter_lines, which buffers a full record.
        for chunk in response.iter_bytes():
            pending.extend(chunk)
            while (index := pending.find(b"\n")) >= 0:
                line = pending[:index]
                del pending[: index + 1]
                if len(line) > _MAX_RESPONSE:
                    raise _unavailable("Ollama returned an oversized update.")
                if line.strip():
                    yield _dict(line)
            if len(pending) > _MAX_RESPONSE:
                raise _unavailable("Ollama returned an oversized update.")
        if pending.strip():
            yield _dict(pending)


def _local_name(name: object, details: dict[str, Any]) -> bool:
    return (
        isinstance(name, str)
        and len(name) <= 160
        and _MODEL_NAME.fullmatch(name) is not None
        and ".." not in name
        and not name.casefold().endswith((":cloud", "-cloud"))
        and not details.get("remote_host")
        and not details.get("remote_model")
    )


def _require_local(client: httpx.Client) -> None:
    cloud = _request(client, "GET", "/api/status").get("cloud")
    if not isinstance(cloud, dict) or cloud.get("disabled") is not True:
        raise _unavailable(
            "Disable Ollama cloud features and restart Ollama before using the local assistant.",
            "assistant_cloud_enabled",
        )


def _models(client: httpx.Client) -> list[LocalModel]:
    rows = _request(client, "GET", "/api/tags").get("models")
    if not isinstance(rows, list):
        raise _unavailable("Ollama did not return a list of installed models.")
    items = {}
    for row in rows[:1_000]:
        if isinstance(row, dict) and _local_name(row.get("name"), row):
            name = cast(str, row["name"])
            digest, size = row.get("digest"), row.get("size")
            items[name] = LocalModel(
                name=name,
                digest=digest if isinstance(digest, str) else None,
                size_bytes=size if type(size) is int and size > 0 else None,
            )
    return [items[name] for name in sorted(items)]


def _inspect(client: httpx.Client, model: str) -> LocalModel:
    info = next((row for row in _models(client) if row.name == model), None)
    if info is None:
        raise AppError("Choose an installed local model.", code="assistant_model_unavailable")
    details = _request(client, "POST", "/api/show", {"model": model})
    if not _local_name(model, details):
        raise AppError("Choose an installed local model.", code="assistant_model_unavailable")
    published = details.get("capabilities")
    capabilities = published if isinstance(published, list) else []
    metadata = details.get("model_info")
    context = (
        next(
            (
                value
                for key, value in metadata.items()
                if key.endswith(".context_length") and type(value) is int and value > 0
            ),
            None,
        )
        if isinstance(metadata, dict)
        else None
    )
    return info.model_copy(
        update={
            "chat": not capabilities or "completion" in capabilities,
            "streaming": True,
            "structured_output": "completion" in capabilities,
            "tool_calling": "tools" in capabilities,
            "thinking": "thinking" in capabilities,
            "context_tokens": context,
        }
    )


def _tool_calls(message: dict[str, Any]) -> tuple[ModelToolCall, ...]:
    items = message.get("tool_calls")
    if not isinstance(items, list):
        return ()
    calls = []
    for item in items[:8]:
        function = item.get("function") if isinstance(item, dict) else None
        if not isinstance(function, dict):
            continue
        name, arguments = function.get("name"), function.get("arguments")
        if isinstance(name, str) and isinstance(arguments, dict):
            calls.append(ModelToolCall(name, arguments))
    return tuple(calls)


def _reply_message(data: dict[str, Any]) -> dict[str, Any]:
    reply = data.get("message")
    if not isinstance(reply, dict):
        raise _unavailable("The model did not return text. Try a different local model.")
    return reply


def _chat_model(client: httpx.Client, request: ModelRequest) -> LocalModel:
    info = _inspect(client, request.model)
    if request.expected_digest is not None and info.digest != request.expected_digest:
        raise AppError("This model changed. Test it again in assistant setup.", code="assistant_verify_model")
    if not info.chat:
        raise AppError("This model cannot generate a conversation.", code="assistant_model_unavailable")
    if request.tools and not info.tool_calling:
        raise AppError("This model does not support app tools.", code="assistant_model_no_tools")
    return info


class OllamaProvider:
    id = "ollama"

    def __init__(self, connector: Callable[[], httpx.Client] = connect):
        self._connect = connector

    def status(self) -> LocalRuntime:
        if network_exposed():
            return LocalRuntime(provider=self.id, state="network_exposed")
        try:
            with self._connect() as client:
                _require_local(client)
                version = _request(client, "GET", "/api/version").get("version")
                return LocalRuntime(
                    provider=self.id,
                    state="ready",
                    version=version if isinstance(version, str) else None,
                    models=_models(client),
                )
        except EngineUnavailableError as err:
            if err.code == "assistant_cloud_enabled":
                return LocalRuntime(provider=self.id, state="cloud_enabled")
            if err.code == "assistant_runtime_unreachable":
                return LocalRuntime(provider=self.id, state="not_running" if installed_runtime() else "missing")
            return LocalRuntime(provider=self.id, state="needs_update")

    @contextmanager
    def _local(self) -> Iterator[httpx.Client]:
        if network_exposed():
            raise _unavailable(
                "TTSNative could not verify that Ollama only listens on this computer. Check its network settings.",
                "assistant_network_exposed",
            )
        with self._connect() as client:
            _require_local(client)
            yield client

    def inspect(self, model: str) -> LocalModel:
        with self._local() as client:
            return _inspect(client, model)

    def installed_names(self) -> list[str]:
        with self._local() as client:
            return [model.name for model in _models(client)]

    def reply(self, request: ModelRequest) -> ModelReply:
        on_token = request.on_token
        payload: dict[str, Any] = {
            "model": request.model,
            "messages": request.messages,
            "stream": on_token is not None,
            "options": {"num_predict": 768},
        }
        if request.tools:
            payload["tools"] = request.tools
        with self._local() as client:
            info = _chat_model(client, request)
            if info.thinking:
                payload["think"] = False
            if on_token is None:
                message = _reply_message(_request(client, "POST", _CHAT_PATH, payload))
                return self._finish(message.get("content"), _tool_calls(message))
            chunks: list[str] = []
            calls: list[ModelToolCall] = []
            length = 0
            for event in _events(client, _CHAT_PATH, payload, 120.0):
                if request.cancel and request.cancel.is_set():
                    raise ModelCanceledError()
                if event.get("done") is True and "message" not in event:
                    break
                message = _reply_message(event)
                calls.extend(_tool_calls(message))
                token = message.get("content")
                if isinstance(token, str) and token and length < 8_000:
                    part = token[: 8_000 - length]
                    chunks.append(part)
                    on_token(part)
                    length += len(part)
            return self._finish("".join(chunks), tuple(calls[:8]))

    @staticmethod
    def _finish(content: Any, calls: tuple[ModelToolCall, ...]) -> ModelReply:
        text = content[:8_000] if isinstance(content, str) else ""
        if not text.strip() and not calls:
            raise _unavailable("The model did not return text. Try a different local model.")
        return ModelReply(text, calls)

    def pull(self, model: str, update: Callable[[dict[str, Any]], None]) -> None:
        with self._local() as client:
            for event in _events(client, "/api/pull", {"model": model, "stream": True}, 30.0):
                update(event)
                if event.get("error"):
                    raise _unavailable(
                        "Ollama could not download the model. Check its storage and internet connection."
                    )
                if event.get("status") == "success":
                    return
        raise _unavailable("Ollama ended the model download before it completed.")

    def remove(self, model: str) -> None:
        with self._local() as client:
            _inspect(client, model)
            with _response(client, "DELETE", "/api/delete", {"model": model}, 5.0):
                return
