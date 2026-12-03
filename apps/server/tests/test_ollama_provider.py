# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify the Ollama adapter's protocol when the runtime is unavailable or malformed.

Scope: Loopback-only runtime detection, model capabilities, and safe token and job streaming.
Does NOT belong: Application permissions or user installations.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import httpx
import psutil
import pytest

from ltts import ollama_provider as ollama
from ltts.errors import AppError, EngineUnavailableError
from ltts.local_model import ModelReply, ModelRequest, ModelToolCall

MODEL = "qwen3:1.7b"


@pytest.fixture(autouse=True)
def closed_network(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ollama.psutil, "net_connections", lambda **_: [])


def _adapter(response: Callable[[httpx.Request], httpx.Response]) -> ollama.OllamaProvider:
    return ollama.OllamaProvider(
        lambda: httpx.Client(base_url=ollama.OLLAMA_ORIGIN, transport=httpx.MockTransport(response), trust_env=False)
    )


def _runtime(request: httpx.Request, *, capabilities: list[str] | None = None) -> httpx.Response:
    routes = {
        "/api/status": {"cloud": {"disabled": True}},
        "/api/version": {"version": "0.40.19"},
        "/api/tags": {"models": [{"name": MODEL, "digest": "a" * 64, "size": 500}]},
        "/api/show": {
            "capabilities": capabilities if capabilities is not None else ["completion", "tools", "thinking"],
            "model_info": {"qwen.context_length": 4096},
        },
    }
    assert request.url.host == "127.0.0.1"
    return httpx.Response(200, json=routes[request.url.path])


def _request(**options: Any) -> ModelRequest:
    return ModelRequest(MODEL, [{"role": "user", "content": "Describe a lighthouse."}], **options)


@pytest.mark.parametrize(("installed", "expected"), [(False, "missing"), (True, "not_running")])
def test_runtime_status_distinguishes_missing_and_stopped(installed: bool, expected: str, monkeypatch) -> None:
    def offline(_: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("unavailable")

    monkeypatch.setattr(ollama, "installed_runtime", lambda: installed)
    assert _adapter(offline).status().state == expected


def test_windows_runtime_detection_checks_only_known_installations(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(ollama.shutil, "which", lambda _: None)
    monkeypatch.delenv("LOCALAPPDATA", raising=False)
    assert ollama.installed_runtime() is False
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    assert ollama.installed_runtime() is False
    application = tmp_path / "Programs" / "Ollama" / "ollama.exe"
    application.parent.mkdir(parents=True)
    application.touch()
    assert ollama.installed_runtime() is True
    monkeypatch.delenv("LOCALAPPDATA")
    monkeypatch.setattr(ollama.shutil, "which", lambda _: str(application))
    assert ollama.installed_runtime() is True


def test_exposed_and_uninspectable_listeners_are_never_contacted(monkeypatch) -> None:
    local = SimpleNamespace(status=psutil.CONN_LISTEN, laddr=SimpleNamespace(ip="127.0.0.1", port=11434))
    outside = SimpleNamespace(status=psutil.CONN_LISTEN, laddr=SimpleNamespace(ip="::", port=11434))
    other = SimpleNamespace(status=psutil.CONN_LISTEN, laddr=SimpleNamespace(ip="::", port=11435))
    connected = SimpleNamespace(status=psutil.CONN_ESTABLISHED, laddr=outside.laddr)
    unbound = SimpleNamespace(status=psutil.CONN_LISTEN, laddr=None)
    monkeypatch.setattr(ollama.psutil, "net_connections", lambda **_: [unbound, other, connected, local, outside])
    adapter = _adapter(lambda _: pytest.fail("An exposed runtime was contacted"))
    assert adapter.status().state == "network_exposed"
    with pytest.raises(EngineUnavailableError, match="only listens on this computer"):
        adapter.inspect(MODEL)

    def denied(**_: str) -> list:
        raise psutil.AccessDenied()

    monkeypatch.setattr(ollama.psutil, "net_connections", denied)
    assert adapter.status().state == "network_exposed"
    with pytest.raises(EngineUnavailableError, match="could not verify"):
        adapter.reply(_request())
    with ollama.connect() as client:
        assert client.base_url.host == "127.0.0.1"


@pytest.mark.parametrize(
    ("response", "state"),
    [
        (httpx.Response(404), "needs_update"),
        (httpx.Response(200, json={"cloud": {"disabled": False}}), "cloud_enabled"),
    ],
)
def test_unsafe_runtime_status_never_queries_models(response, state: str) -> None:
    def reply(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/api/status"
        return response

    assert _adapter(reply).status().state == state


@pytest.mark.parametrize("terminal_record", [False, True])
def test_provider_reports_local_model_and_sanitizes_tool_calls(terminal_record: bool) -> None:
    tokens: list[str] = []
    calls = [
        None,
        {"function": []},
        {"function": {"name": 3, "arguments": {}}},
        {"function": {"name": "find_book", "arguments": '{ "query": "abc" }'}},
        {"function": {"name": "find_book", "arguments": {"query": "Lighthouse"}}},
    ]

    def reply(request: httpx.Request) -> httpx.Response:
        if request.url.path != "/api/chat":
            return _runtime(request)
        assert json.loads(request.content)["think"] is False
        assert json.loads(request.content)["tools"] == [{"type": "function"}]
        records = [
            {"message": {"content": "x" * 8_001, "tool_calls": calls}},
            {"message": {}},
            {"message": {"content": ""}},
            {"message": {"content": "More than the allowed limit."}},
        ]
        if terminal_record:
            records.append({"done": True})
        return httpx.Response(200, content="\n\n".join(json.dumps(item) for item in records))

    adapter = _adapter(reply)
    status = adapter.status()
    assert status.version == "0.40.19" and status.models[0].size_bytes == 500
    info = adapter.inspect(MODEL)
    assert info.context_tokens == 4096
    assert info.chat and info.streaming and info.structured_output and info.tool_calling
    result = adapter.reply(_request(on_token=tokens.append, tools=[{"type": "function"}], expected_digest="a" * 64))
    assert tokens == ["x" * 8_000]
    assert result == ModelReply(tokens[0], (ModelToolCall("find_book", {"query": "Lighthouse"}),))


def test_unknown_runtime_metadata_and_tool_only_completions() -> None:
    def reply(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/version":
            return httpx.Response(200, json={"version": 42})
        if request.url.path == "/api/tags":
            return httpx.Response(200, json={"models": [{"name": MODEL, "size": 0, "digest": 9}]})
        if request.url.path == "/api/show":
            return httpx.Response(
                200,
                json={
                    "capabilities": ["completion", "tools"],
                    "model_info": {"other": 4096, "name.context_length": False, "alternate.context_length": 0},
                },
            )
        if request.url.path == "/api/chat":
            return httpx.Response(
                200,
                json={
                    "message": {
                        "tool_calls": [
                            {"function": {"name": "app_capabilities", "arguments": {}}},
                        ]
                    }
                },
            )
        return _runtime(request)

    adapter = _adapter(reply)
    assert adapter.status().version is None
    model = adapter.inspect(MODEL)
    assert model.digest is None and model.size_bytes is None and model.context_tokens is None
    assert adapter.reply(_request(tools=[{"type": "function"}])) == ModelReply(
        "", (ModelToolCall("app_capabilities", {}),)
    )


def test_provider_checks_distinct_writing_and_tool_capabilities() -> None:
    embed = _adapter(lambda request: _runtime(request, capabilities=["embedding"]))
    with pytest.raises(AppError, match="cannot generate"):
        embed.reply(_request())
    writer = _adapter(lambda request: _runtime(request, capabilities=["completion"]))
    with pytest.raises(AppError, match="does not support app tools"):
        writer.reply(_request(tools=[{"type": "function"}]))


def test_provider_never_sends_text_to_a_model_that_changed_after_verification() -> None:
    def reply(request: httpx.Request) -> httpx.Response:
        assert request.url.path != "/api/chat"
        return _runtime(request)

    adapter = _adapter(reply)
    with pytest.raises(AppError, match="Test it again"):
        adapter.reply(_request(expected_digest="b" * 64))


@pytest.mark.parametrize(
    ("records", "error"),
    [
        ('{"status":"downloading"}\n{"status":"success"}', None),
        ('{"error":"private upstream detail"}\n', "could not download"),
        ('{"status":"downloading"}\n', "ended the model download"),
    ],
)
def test_pull_reports_progress_and_handles_terminal_events(records: str, error: str | None) -> None:
    def reply(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/pull":
            assert json.loads(request.content) == {"model": MODEL, "stream": True}
            return httpx.Response(200, content=records)
        return _runtime(request)

    adapter = _adapter(reply)
    events: list[dict[str, Any]] = []
    if error:
        with pytest.raises(EngineUnavailableError, match=error):
            adapter.pull(MODEL, events.append)
    else:
        adapter.pull(MODEL, events.append)
        assert [event["status"] for event in events] == ["downloading", "success"]


@pytest.mark.parametrize("suffix", ["", "\n"])
def test_oversized_job_records_are_rejected(suffix: str, monkeypatch) -> None:
    monkeypatch.setattr(ollama, "_MAX_RESPONSE", 500)
    adapter = _adapter(
        lambda request: (
            httpx.Response(200, content="x" * 501 + suffix) if request.url.path == "/api/pull" else _runtime(request)
        )
    )
    with pytest.raises(EngineUnavailableError, match="oversized update"):
        adapter.pull(MODEL, lambda _: pytest.fail("An oversized update was forwarded"))


def test_remove_checks_that_model_is_local_and_exists() -> None:
    deleted: list[str] = []

    def reply(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/delete":
            assert request.method == "DELETE"
            deleted.append(json.loads(request.content)["model"])
            return httpx.Response(204)
        return _runtime(request)

    adapter = _adapter(reply)
    with pytest.raises(AppError, match="installed local model"):
        adapter.remove("not-installed")
    adapter.remove(MODEL)
    assert deleted == [MODEL]
