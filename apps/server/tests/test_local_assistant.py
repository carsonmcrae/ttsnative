# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify that the optional assistant can exchange bounded text with local Ollama only.

Scope: Opt-in, cloud preflight, local model verification, and safe errors using a mock transport.
Does NOT belong: Downloading Ollama, models, or calling a live inference service.
"""

from __future__ import annotations

import json
from collections.abc import Callable

import httpx
import pytest
from fastapi.testclient import TestClient

from ltts import local_assistant as assistant
from ltts import ollama_provider as ollama
from ltts.container import Services
from ltts.errors import BusyError


@pytest.fixture(autouse=True)
def local_listener(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ollama.psutil, "net_connections", lambda **_: [])


def _mock(monkeypatch: pytest.MonkeyPatch, response: Callable[[httpx.Request], httpx.Response]) -> None:
    monkeypatch.setattr(
        assistant,
        "_connect",
        lambda: httpx.Client(base_url=ollama.OLLAMA_ORIGIN, trust_env=False, transport=httpx.MockTransport(response)),
    )


def _enable(client: TestClient) -> None:
    assert client.put("/api/local-assistant/settings", json={"enabled": True}).json()["enabled"] is True


def _status() -> httpx.Response:
    return httpx.Response(200, json={"cloud": {"disabled": True, "source": "config"}})


def _local_response(path: str) -> httpx.Response:
    if path == "/api/status":
        return _status()
    if path == "/api/tags":
        return httpx.Response(200, json={"models": [{"name": "writer:small"}]})
    assert path == "/api/show"
    return httpx.Response(200, json={"details": {}})


def _chat(client: TestClient, **changes: object) -> httpx.Response:
    return client.post(
        "/api/local-assistant/chat",
        json={"model": "writer:small", "messages": [{"role": "user", "content": "Expand this paragraph."}], **changes},
    )


def test_rejected_generation_does_not_release_the_current_claim() -> None:
    with assistant._claim_generation():
        for _ in range(2):
            with pytest.raises(BusyError), assistant._claim_generation():
                pytest.fail("A concurrent request acquired the model")
    with assistant._claim_generation():
        assert assistant._GENERATING.locked()


def test_settings_opt_in_and_block_remote(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    _mock(monkeypatch, lambda _: pytest.fail("Ollama was contacted while disabled"))
    settings = "/api/local-assistant/settings"
    assert client.get(settings).json()["enabled"] is False
    assert client.get("/api/local-assistant/models").status_code == 403
    assert _chat(client).status_code == 403
    _enable(client)
    assert client.get(settings).json()["enabled"] is True
    assert client.put(settings, json={"enabled": False}).json()["enabled"] is False
    assert client.put(settings, json={"enabled": True, "origin": "elsewhere"}).status_code == 422
    monkeypatch.setattr(assistant, "local_peer", lambda *_: False)
    assert client.get(settings).json()["error"]["code"] == "not_allowed_remotely"


def test_only_local_models_and_text_are_exchanged(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []

    def response(request: httpx.Request) -> httpx.Response:
        assert request.url.host == "127.0.0.1"
        calls.append(request.url.path)
        routes = {
            "/api/status": _status(),
            "/api/tags": httpx.Response(
                200,
                json={
                    "models": [
                        {"name": "writer:small"},
                        {"name": "writer:small"},
                        {"name": "remote:cloud"},
                        {"name": "remote:alias", "remote_host": "example.invalid"},
                        {"name": "../invalid"},
                        {"name": "local/../unsafe"},
                        {"name": "x" * 161},
                        {"name": "remote-CLOUD"},
                        {"name": "remote:alias", "remote_model": "hosted"},
                        "not a model record",
                        {"name": 7},
                        {},
                    ]
                },
            ),
            "/api/show": httpx.Response(200, json={"details": {}}),
            "/api/chat": httpx.Response(200, json={"message": {"content": "The moon rose."}}),
        }
        if request.url.path == "/api/chat":
            body = json.loads(request.content)
            assert body["model"] == "writer:small"
            assert body["messages"][-1]["content"].endswith("The moon appeared.")
            assert body["stream"] is False and "tools" not in body
        return routes[request.url.path]

    _enable(client)
    _mock(monkeypatch, response)
    assert client.get("/api/local-assistant/models").json() == {"models": ["writer:small"]}
    assert _chat(client, selectedText="The moon appeared.").json() == {"content": "The moon rose."}
    assert calls == ["/api/status", "/api/tags", "/api/status", "/api/tags", "/api/show", "/api/chat"]
    assert _chat(client, model="remote:cloud").json()["error"]["code"] == "assistant_model_unavailable"


@pytest.mark.parametrize(
    ("provider_status", "expected"),
    [
        (httpx.Response(200, json={"cloud": {"disabled": False}}), "Disable Ollama cloud"),
        (httpx.Response(200, json={"cloud": {"disabled": 1}}), "Disable Ollama cloud"),
        (httpx.Response(200, json={}), "Disable Ollama cloud"),
        (httpx.Response(404), "Update Ollama"),
        (httpx.Response(302, headers={"location": "https://example.invalid"}), "Update Ollama"),
        (httpx.Response(200, content=b"invalid json"), "unreadable"),
        (httpx.Response(200, json=["unexpected"]), "unreadable"),
    ],
)
def test_unsafe_provider_never_receives_prompts(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, provider_status: httpx.Response, expected: str
) -> None:
    def response(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/api/status" and request.content == b""
        return provider_status

    _enable(client)
    _mock(monkeypatch, response)
    rejected = _chat(client)
    assert rejected.status_code == 503
    assert expected in rejected.json()["error"]["message"]


def test_recheck_model_before_sending_text(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    def response(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/show":
            return httpx.Response(200, json={"remote_model": "hosted"})
        return _local_response(request.url.path)

    _enable(client)
    _mock(monkeypatch, response)
    assert _chat(client).json()["error"]["code"] == "assistant_model_unavailable"


def test_validate_context_and_in_flight_requests(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    _enable(client)
    _mock(monkeypatch, lambda _: pytest.fail("Rejected input contacted Ollama"))
    assert _chat(client, messages=[{"role": "assistant", "content": "Already answered."}]).status_code == 400
    assert _chat(client, messages=[{"role": "user", "content": " "}]).status_code == 400
    assert (
        _chat(client, messages=[{"role": "user", "content": "x" * 8_000}] * 4).json()["error"]["code"]
        == "assistant_context_limit"
    )
    with assistant._GENERATING:
        assert _chat(client).status_code == 429


@pytest.mark.parametrize(
    ("error", "expected"),
    [(httpx.ConnectError("offline"), "Start Ollama"), (httpx.ReadTimeout("slow"), "too long")],
)
def test_provider_connection_failures_are_safe(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, error: httpx.RequestError, expected: str
) -> None:
    def response(_: httpx.Request) -> httpx.Response:
        raise error

    _enable(client)
    _mock(monkeypatch, response)
    rejected = _chat(client)
    assert rejected.status_code == 503
    assert expected in rejected.json()["error"]["message"]


def test_connection_is_loopback_and_does_not_follow_redirects() -> None:
    with assistant._connect() as client:
        assert client.base_url == "http://127.0.0.1:11434"
        assert not client.trust_env
        assert not client.follow_redirects


@pytest.mark.parametrize(
    ("route", "failure", "expected"),
    [
        ("/api/tags", httpx.Response(200, json={"models": {}}), "a list of installed models"),
        ("/api/show", httpx.Response(404), "Check that the model is installed"),
        ("/api/chat", httpx.Response(200, json={}), "did not return text"),
        ("/api/chat", httpx.Response(200, json={"message": {"content": {"text": "nested"}}}), "did not return text"),
        ("/api/chat", httpx.Response(200, json={"message": {"content": " \t\n"}}), "did not return text"),
    ],
)
def test_rejects_invalid_provider_results(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    route: str,
    failure: httpx.Response,
    expected: str,
) -> None:
    calls: list[str] = []

    def response(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        calls.append(path)
        if path == route:
            return failure
        return _local_response(path)

    _enable(client)
    _mock(monkeypatch, response)
    rejected = _chat(client)
    assert rejected.status_code == 503
    assert rejected.json()["error"]["code"] == "assistant_unavailable"
    assert expected in rejected.json()["error"]["message"]
    assert calls[-1] == route


def test_bounds_provider_bytes_and_reply_text(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ollama, "_MAX_RESPONSE", 32_768)
    content = "Moonrise. " * 901
    replies = iter(("x" * 32_769, content))

    def response(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/chat":
            body = json.loads(request.content)
            assert body["messages"][-1] == {"role": "user", "content": "Expand this paragraph."}
            return httpx.Response(200, json={"message": {"content": next(replies)}})
        return _local_response(request.url.path)

    _enable(client)
    _mock(monkeypatch, response)
    rejected = _chat(client)
    assert rejected.status_code == 503
    assert "more information" in rejected.json()["error"]["message"]

    accepted = _chat(client, selectedText=" ")
    assert accepted.status_code == 200
    assert accepted.json() == {"content": content[:8_000]}


def test_assistant_refuses_the_lan_listener(
    client: TestClient,
    services: Services,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    scope = {"type": "http", "app": client.app, "client": ("127.0.0.1", 80), "headers": []}
    request = assistant.Request(scope)
    monkeypatch.setattr(services.lan, "serving", lambda _: True)
    with pytest.raises(assistant.ForbiddenError, match="on the computer running TTSNative"):
        assistant._host(request, services)
