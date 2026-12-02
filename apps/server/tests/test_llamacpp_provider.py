# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Check the offline llama-server adapter across process and API boundaries.

Scope: Native listener and model identity, writing replies, and refusal before sending a prompt.
Does NOT belong: Starting a runtime or assigning app permissions.
"""

from __future__ import annotations

import json
from pathlib import Path
from threading import Event
from types import SimpleNamespace
from typing import Any

import httpx
import psutil
import pytest

from ltts import llamacpp_provider as llama
from ltts.errors import AppError, EngineUnavailableError
from ltts.local_model import ModelCanceledError, ModelRequest


class Runtime:
    def __init__(self, model_path: Path, monkeypatch: pytest.MonkeyPatch):
        self.path = model_path
        self.path.write_bytes(b"GGUFtest")
        self.alias = "Harbor"
        self.monkeypatch = monkeypatch
        self.count = 0
        self.started = 17000.0
        self.settings: dict[str, Any] = {
            "build_info": "b9000-abc123",
            "model_path": str(self.path),
            "default_generation_settings": {"n_ctx": 8_192},
        }
        self.entry: dict[str, Any] = {
            "id": self.alias,
            "object": "model",
            "owned_by": "llamacpp",
            "architecture": {"output_modalities": ["text"]},
            "meta": {"n_vocab": 24_000},
        }
        self.catalog = {"object": "list", "data": [self.entry]}
        self.replies: list[dict[str, Any]] = []
        self.response = httpx.Response(200, json={"choices": [{"message": {"content": " Harbor lights. "}}]})
        self.override = {}
        monkeypatch.setattr(llama.psutil, "net_connections", lambda **_: [_listener()])
        self.process = SimpleNamespace(
            exe=lambda: str(self.path.with_name("llama-server.exe")),
            cmdline=lambda: ["llama-server.exe", "--offline", "-m", str(self.path), "--alias", self.alias],
            environ=dict,
            create_time=lambda: self.started,
        )
        monkeypatch.setattr(llama.psutil, "Process", lambda _: self.process)
        self.provider = llama.LlamaCppProvider(
            lambda: httpx.Client(transport=httpx.MockTransport(self.handle), follow_redirects=True)
        )

    def handle(self, request: httpx.Request) -> httpx.Response:
        assert str(request.url).startswith(llama.LLAMA_CPP_ORIGIN + "/")
        self.count += 1
        path = request.url.path
        if path in self.override:
            return self.override[path]
        if request.method == "GET":
            assert not request.content or request.content == b"null"
            return httpx.Response(200, json={"/props": self.settings, "/v1/models": self.catalog}[path])
        assert path == "/v1/chat/completions"
        self.replies.append(json.loads(request.content))
        return self.response

    def request(self, **options: Any) -> ModelRequest:
        return ModelRequest(self.alias, [{"role": "user", "content": "Describe the harbor."}], **options)


def _listener(ip: str = "127.0.0.1", pid: int | None = 12) -> SimpleNamespace:
    return SimpleNamespace(status=psutil.CONN_LISTEN, laddr=SimpleNamespace(ip=ip, port=8080), pid=pid)


@pytest.fixture
def runtime(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Runtime:
    return Runtime(tmp_path / "harbor model.gguf", monkeypatch)


def test_writing_uses_native_model_and_strips_extra_message_fields(runtime: Runtime) -> None:
    status = runtime.provider.status()
    info = runtime.provider.inspect(runtime.alias)
    assert (status.state, status.version, status.models) == ("ready", "b9000-abc123", [info])
    assert info.name == runtime.alias and info.context_tokens == 8_192
    assert info.size_bytes == runtime.path.stat().st_size and info.streaming and not info.tool_calling
    request = ModelRequest(
        runtime.alias,
        [{"role": "user", "content": "Describe the harbor.", "attached_file": "https://example.org/book"}],
        expected_digest=info.digest,
    )
    assert runtime.provider.reply(request).content == "Harbor lights."
    assert runtime.replies == [
        {
            "model": runtime.alias,
            "messages": [{"role": "user", "content": "Describe the harbor."}],
            "max_tokens": 768,
            "stream": False,
        }
    ]
    with llama.connect() as client:
        assert str(client.base_url).rstrip("/") == llama.LLAMA_CPP_ORIGIN
        assert not client.follow_redirects and not client.trust_env


def test_models_without_alias_keep_their_path_out_of_the_display_name(runtime: Runtime) -> None:
    runtime.process.cmdline = lambda: [
        "llama-server",
        "--host",
        "127.0.0.1",
        "--port",
        "8080",
        "--offline",
        "--model",
        str(runtime.path),
        "-ngl",
        "-1",
    ]
    runtime.entry["id"] = str(runtime.path)
    runtime.entry.pop("architecture")
    runtime.alias = runtime.path.name
    assert runtime.provider.status().models[0].name == runtime.path.name
    runtime.provider.reply(runtime.request())
    assert runtime.replies[0]["model"] == str(runtime.path)


@pytest.mark.parametrize("installed", [None, "llama-server.exe"])
def test_missing_and_stopped_runtime(runtime: Runtime, installed: str | None) -> None:
    runtime.monkeypatch.setattr(llama.psutil, "net_connections", lambda **_: [])
    runtime.monkeypatch.setattr(llama.shutil, "which", lambda _: installed)
    assert runtime.provider.status().state == ("not_running" if installed else "missing")
    assert runtime.count == 0


@pytest.mark.parametrize("listeners", [[_listener("::")], [_listener(pid=None)], [_listener(), _listener()]])
def test_exposed_or_ambiguous_listener_is_not_contacted(runtime: Runtime, listeners: list[SimpleNamespace]) -> None:
    runtime.monkeypatch.setattr(llama.psutil, "net_connections", lambda **_: listeners)
    assert runtime.provider.status().state == "network_exposed"
    assert runtime.count == 0


@pytest.mark.parametrize("probe", ["net_connections", "Process"])
def test_missing_os_permissions_fail_closed(runtime: Runtime, probe: str) -> None:
    def denied(*_: str, **__: str) -> None:
        raise psutil.AccessDenied()

    runtime.monkeypatch.setattr(llama.psutil, probe, denied)
    with pytest.raises(EngineUnavailableError, match="offline mode"):
        runtime.provider.reply(runtime.request())
    assert runtime.count == 0


@pytest.mark.parametrize(
    "overrides",
    [
        {"exe": lambda: "proxy.exe"},
        {"environ": lambda: {"LLAMA_ARG_RPC": "remote:1234"}},
        {"cmdline": lambda: ["llama-server", "--offline", "--connect"]},
        {"cmdline": lambda: ["llama-server", "--offline", "--host", "::"]},
        {"cmdline": lambda: ["llama-server", "--offline", "--port", "8081"]},
        {"cmdline": lambda: ["llama-server", "--offline", "-m", "a", "--model", "b"]},
        {"cmdline": lambda: ["llama-server", "--offline", "--model"]},
        {"cmdline": lambda: ["llama-server", "--offline", "--model", "--host", "value"]},
        {"cmdline": lambda: ["llama-server", "--host", "127.0.0.1"]},
    ],
)
def test_delegating_or_unproven_launch_modes_are_rejected(runtime: Runtime, overrides: dict[str, Any]) -> None:
    vars(runtime.process).update(overrides)
    assert runtime.provider.status().state == "network_exposed"
    assert runtime.count == 0


@pytest.mark.parametrize("model_path", ["", "//fileserver/staged.gguf", "https://example.org/cloud.gguf", "other.bin"])
def test_rejects_nonlocal_or_invalid_model_paths(runtime: Runtime, model_path: str) -> None:
    runtime.process.cmdline = lambda: ["llama-server", "--offline", "-m", model_path]
    assert runtime.provider.status().state != "ready"
    assert runtime.count == 0


@pytest.mark.parametrize("kind", ["missing", "directory", "unknown magic"])
def test_requires_actual_regular_gguf(runtime: Runtime, kind: str) -> None:
    runtime.path.unlink()
    if kind == "directory":
        runtime.path.mkdir()
    elif kind == "unknown magic":
        runtime.path.write_bytes(b"HTML")
    assert runtime.provider.status().state == "needs_update"
    assert runtime.count == 0


@pytest.mark.parametrize(
    "key,value",
    [
        ("model_path", None),
        ("model_path", "https://example.org/remote.gguf"),
        ("build_info", "OpenAI proxy"),
        ("build_info", None),
        ("default_generation_settings", {"n_ctx": 0}),
        ("default_generation_settings", {"n_ctx": True}),
        ("default_generation_settings", []),
    ],
)
def test_refuses_unverified_native_properties(runtime: Runtime, key: str, value: Any) -> None:
    runtime.settings[key] = value
    assert runtime.provider.status().state == "needs_update"
    assert not runtime.replies


@pytest.mark.parametrize("key", ["connect_code", "cors_proxy_enabled", "ui_agent"])
def test_refuses_native_proxy_or_agent_features(runtime: Runtime, key: str) -> None:
    runtime.settings[key] = True
    assert runtime.provider.status().state == "network_exposed"
    assert not runtime.replies


@pytest.mark.parametrize(
    "key,value",
    [
        ("owned_by", "other"),
        ("object", "list"),
        ("architecture", {"output_modalities": ["audio"]}),
        ("architecture", {"output_modalities": None}),
        ("meta", None),
        ("id", None),
        ("id", "faker"),
    ],
)
def test_model_list_must_match_native_model_identity(runtime: Runtime, key: str, value: Any) -> None:
    runtime.entry[key] = value
    with pytest.raises(EngineUnavailableError):
        runtime.provider.reply(runtime.request())
    assert not runtime.replies


@pytest.mark.parametrize(
    "candidate",
    [
        {"object": "other", "data": []},
        {"object": "list", "data": None},
        {"object": "list", "data": []},
        {"object": "list", "data": ["remote"]},
    ],
)
def test_invalid_router_catalog_is_not_used(runtime: Runtime, candidate: dict[str, Any]) -> None:
    runtime.catalog = candidate
    assert runtime.provider.status().state == "needs_update"


def test_unavailable_or_redirecting_http_metadata_is_not_trusted(runtime: Runtime) -> None:
    runtime.override["/props"] = httpx.Response(302, headers={"location": "https://example.org"})
    assert runtime.provider.status().state == "needs_update"
    assert runtime.count == 1
    runtime.override["/props"] = httpx.Response(200, content=b"invalid JSON")
    assert runtime.provider.status().state == "needs_update"


def test_metadata_is_bounded_and_must_identify_the_started_file(runtime: Runtime) -> None:
    runtime.override["/props"] = httpx.Response(200, content=b"x" * (llama._MAX_WIRE_BYTES + 1))
    with pytest.raises(EngineUnavailableError, match="too much response data"):
        runtime.provider.inspect(runtime.alias)
    runtime.override.clear()
    different = runtime.path.with_name("different.gguf")
    different.write_bytes(b"GGUF")
    runtime.settings["model_path"] = str(different)
    assert runtime.provider.status().state == "needs_update"
    assert not runtime.replies


@pytest.mark.parametrize("name", ["harbor\n", "x" * 161])
def test_model_alias_must_be_a_valid_display_name(runtime: Runtime, name: str) -> None:
    runtime.alias = name
    runtime.entry["id"] = name
    assert runtime.provider.status().state == "needs_update"


def test_model_disappearing_during_discovery_is_not_advertised(runtime: Runtime) -> None:
    def remove_file_after_props(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/models":
            runtime.path.unlink()
        return runtime.handle(request)

    provider = llama.LlamaCppProvider(lambda: httpx.Client(transport=httpx.MockTransport(remove_file_after_props)))
    assert provider.status().state == "needs_update"


@pytest.mark.parametrize("failure", [httpx.ReadTimeout("timeout"), httpx.ConnectError("disconnected")])
def test_timeout_or_disconnection_does_not_leave_runtime_ready(runtime: Runtime, failure: Exception) -> None:
    def disconnected(_: httpx.Request) -> httpx.Response:
        raise failure

    provider = llama.LlamaCppProvider(lambda: httpx.Client(transport=httpx.MockTransport(disconnected)))
    assert provider.status().state != "ready"


def test_swapped_gguf_and_changed_alias_require_reverification(runtime: Runtime) -> None:
    info = runtime.provider.inspect(runtime.alias)
    runtime.path.write_bytes(b"GGUFreplacement")
    with pytest.raises(AppError, match="Verify"):
        runtime.provider.reply(runtime.request(expected_digest=info.digest))
    with pytest.raises(AppError, match="Verify"):
        runtime.provider.inspect("unknown")
    assert not runtime.replies


def test_listener_is_checked_again_before_posting(runtime: Runtime) -> None:
    previous = runtime.provider.inspect(runtime.alias)
    times = iter((runtime.started, runtime.started + 1))
    runtime.process.create_time = lambda: next(times)
    with pytest.raises(EngineUnavailableError, match="offline mode"):
        runtime.provider.reply(runtime.request(expected_digest=previous.digest))
    assert not runtime.replies


def test_cancellation_tools_and_media_are_checked_before_connecting(runtime: Runtime) -> None:
    canceled = Event()
    canceled.set()
    with pytest.raises(ModelCanceledError):
        runtime.provider.reply(runtime.request(cancel=canceled))
    with pytest.raises(AppError, match="writing only"):
        runtime.provider.reply(runtime.request(tools=[{"name": "command"}]))
    image_turn = ModelRequest(runtime.alias, [{"role": "user", "content": [{"type": "image_url"}]}])
    with pytest.raises(AppError, match="plain text"):
        runtime.provider.reply(image_turn)
    assert runtime.count == 0


def test_writing_text_stream_returns_tokens_and_ignores_reasoning_and_tool_arguments(runtime: Runtime) -> None:
    runtime.response = httpx.Response(
        200,
        content=(
            b": heartbeat\n\n"
            b'data: {"choices":[{"delta":{"reasoning_content":"private","tool_calls":[]}}]}\n\n'
            b'data: {"choices":[{"delta":{"content":"The harbor"}}]}\r\n\r\n'
            b'data: {"choices":[{"delta":{"content":" glows."}}]}\n\n'
            b'data: {"choices":[],"usage":{"completion_tokens":5}}\n\n'
            b"data: [DONE]\n\n"
        ),
    )
    tokens: list[str] = []
    reply = runtime.provider.reply(runtime.request(on_token=tokens.append))
    assert runtime.replies[0]["stream"] is True
    assert reply.content == "The harbor glows."
    assert reply.calls == ()
    assert tokens == ["The harbor", " glows."]


@pytest.mark.parametrize(
    "status,body,pattern",
    [
        (200, b"data: incomplete\n\n", "supported llama-server"),
        (200, b'data: {"choices":[]}\n\n', "unreadable"),
        (200, b": heartbeat\n\n", "before finishing"),
        (418, b"", "could not complete"),
    ],
)
def test_invalid_completion_or_truncated_stream_is_not_reported_as_success(
    runtime: Runtime, status: int, body: bytes, pattern: str
) -> None:
    runtime.response = httpx.Response(status, content=body)
    with pytest.raises(EngineUnavailableError, match=pattern):
        runtime.provider.reply(runtime.request(on_token=lambda _: None))
