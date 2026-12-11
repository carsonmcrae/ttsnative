# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Exercise custom writing connections with a mocked model endpoint.

Scope: Credential handling, activation, compatibility, transport and streamed replies.
Does NOT belong: Live inference or provider credentials.
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from pathlib import Path
from threading import Event
from typing import Literal

import httpx
import pytest
from fastapi.testclient import TestClient

from ltts import custom_assistant_provider as custom
from ltts import local_assistant as assistant
from ltts.container import Services
from ltts.errors import AppError
from ltts.local_model import ModelCanceledError, ModelRequest
from ltts.preferences import LocalAssistantConfig
from ltts.secrets import SecretStore
from test_assistant_setup import PATH, _stream

_SETUP = PATH + "/setup"
_CUSTOM = _SETUP + "/custom"
_MODEL = "service/author"
_URL = "https://writer.example/gateway/v1"
_KEY = "fixture-key"
_VERIFY = {"provider": "custom", "model": _MODEL, "confirm": True}
_BODY = {"baseUrl": _URL, "model": _MODEL, "apiKey": _KEY}


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


def _text(content: str) -> httpx.Response:
    return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})


class _Fragments(httpx.AsyncByteStream):
    def __init__(self, *chunks: bytes):
        self.chunks = chunks

    async def __aiter__(self) -> AsyncIterator[bytes]:
        for chunk in self.chunks:
            yield chunk


def test_custom_connection_verifies_and_writes_with_the_configured_credentials(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    requests: list[dict[str, object]] = []

    def endpoint(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == _URL + "/chat/completions"
        assert request.method == "POST"
        assert request.headers["Authorization"] == f"Bearer {_KEY}"
        payload = json.loads(request.content)
        requests.append(payload)
        if payload["stream"]:
            return httpx.Response(
                200,
                headers={"content-type": "Text/Event-Stream; charset=utf-8"},
                stream=_Fragments(
                    b': heartbeat\r\ndata: {"choices":[{"delta":{"role":"assistant"}}]}\r\n\r\n',
                    b'data: {"choices":[{"delta":{"content":"The moon',
                    b' rose."}}]}\n',
                    b'data: {"choices":[],"usage":{}}\r\n',
                    b"data: [DONE]",
                ),
            )
        return _text("A bright lighthouse.")

    provider_factory = custom.CustomAssistantProvider
    transport = httpx.MockTransport(endpoint)
    monkeypatch.setattr(
        assistant, "CustomAssistantProvider", lambda connection: provider_factory(connection, transport)
    )
    assert client.get(_CUSTOM).json() == {"baseUrl": None, "model": None, "hasKey": False, "revision": None}
    assert client.get(_SETUP, params={"provider": "custom"}).json()["runtime"]["state"] == "missing"
    assert client.post(_SETUP + "/verify", json=_VERIFY).json()["error"]["code"] == "assistant_custom_not_configured"
    saved = client.put(_CUSTOM, json=_BODY).json()
    assert saved == {"baseUrl": _URL, "model": _MODEL, "hasKey": True, "revision": saved["revision"]}
    assert client.get(_CUSTOM).json() == saved
    status = client.get(_SETUP, params={"provider": "custom"}).json()
    assert status["runtime"]["models"][0]["name"] == _MODEL
    assert not status["verified"] and not status["recommendations"] and status["installerUrl"] == ""
    assert not requests

    info = client.get(_SETUP + "/model", params={"model": _MODEL, "provider": "custom"}).json()
    assert info["streaming"] and not info["toolCalling"]
    config = {"enabled": True, "selectedProvider": "custom", "selectedModel": _MODEL, "allowAppActions": True}
    assert client.put(PATH + "/settings", json=config).status_code == 403
    assert client.put(PATH + "/settings", json={**config, "customRevision": info["digest"]}).status_code == 403
    checked = client.post(_SETUP + "/verify", json={**_VERIFY, "customRevision": saved["revision"]}).json()
    assert checked["message"] == "Writing connection verified." and not checked["toolsVerified"]
    assert requests == [
        {
            "model": _MODEL,
            "stream": False,
            "max_tokens": 2048,
            "messages": [{"role": "user", "content": "Write one short sentence about a lighthouse."}],
        }
    ]
    assert client.get(_SETUP, params={"provider": "custom"}).json()["verified"][0]["digest"] == info["digest"]
    assert client.put(_CUSTOM, json={"baseUrl": _URL + "/", "model": _MODEL}).json()["hasKey"]
    assert (
        client.get(_SETUP + "/model", params={"model": _MODEL, "provider": "custom"}).json()["digest"] == info["digest"]
    )

    native_config = {"enabled": True, "selectedProvider": "llama-cpp", "selectedModel": "Local GGUF"}
    assert client.put(PATH + "/settings", json=native_config).status_code == 200
    assert _stream(client, provider="custom", model=_MODEL)[-1]["code"] == "assistant_custom_activate"
    active = client.put(PATH + "/settings", json={**config, "customRevision": info["digest"]}).json()
    assert active["selectedProvider"] == "custom" and "customRevision" not in active
    _verify_older_version_preferences(client, services)
    turn = {"provider": "custom", "model": _MODEL, "customRevision": info["digest"], "confirmCustomData": True}
    reply = _stream(client, **turn, selectedText="A quiet village")
    assert "".join(event["text"] for event in reply if event["type"] == "token") == "The moon rose."
    assert reply[-1]["reply"]["content"] == "The moon rose."
    turns = requests[-1]["messages"]
    assert isinstance(turns, list)
    assert turns[-1]["content"].endswith("Selected manuscript excerpt for reference:\nA quiet village")
    assert "tools" not in requests[-1]
    assert _stream(client, **turn, useAppTools=True)[-1]["code"] == "assistant_actions_disabled"
    assert len(requests) == 2


def test_changed_or_cleared_key_invalidates_the_connection(client: TestClient) -> None:
    params = {"provider": "custom", "model": _MODEL}
    assert client.put(_CUSTOM, json=_BODY).json()["hasKey"]
    original = client.get(_SETUP + "/model", params=params).json()["digest"]
    assert client.put(_CUSTOM, json={**_BODY, "apiKey": "replaced-key"}).json()["hasKey"]
    assert client.get(_SETUP + "/model", params=params).json()["digest"] != original
    assert client.put(_CUSTOM, json={**_BODY, "apiKey": ""}).json()["hasKey"] is False
    assert client.put(_CUSTOM, json=_BODY).json()["hasKey"]
    assert (
        client.put(_CUSTOM, json={"baseUrl": "https://different.example/v1", "model": _MODEL}).json()["hasKey"] is False
    )
    assert client.delete(_CUSTOM).status_code == 204
    assert client.get(_CUSTOM).json()["baseUrl"] is None


def test_read_handles_concurrent_disconnect(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    secrets = SecretStore(tmp_path)

    def removed(_: str) -> str:
        raise FileNotFoundError

    monkeypatch.setattr(secrets, "get", removed)
    assert custom.CustomAssistantStore(secrets).settings().base_url is None


class _LegacyAssistantConfig(LocalAssistantConfig):
    selected_provider: Literal["ollama", "llama-cpp"] = "ollama"


def _verify_older_version_preferences(client: TestClient, services: Services) -> None:
    store = services.preferences
    older = _LegacyAssistantConfig.model_validate(store._read("local-assistant"))
    assert older.selected_provider == "llama-cpp" and older.selected_model == "Local GGUF"
    store._save("local-assistant", older.model_copy(update={"remember_chat": True, "show_launcher": False}))
    restored = client.get(PATH + "/settings").json()
    assert restored["selectedProvider"] == "custom" and restored["selectedModel"] == _MODEL
    assert restored["rememberChat"] and not restored["showLauncher"]
    assert client.put(PATH + "/settings", json={**restored, "showLauncher": True}).json()["showLauncher"] is True


def test_replacement_requires_reactivation_even_for_the_same_model(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[str] = []

    def endpoint(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.host)
        return _text("A light shines in the fog.")

    transport = httpx.MockTransport(endpoint)
    monkeypatch.setattr(
        assistant, "CustomAssistantProvider", lambda cfg: custom.CustomAssistantProvider(cfg, transport)
    )
    settings = PATH + "/settings"
    config = {"enabled": True, "selectedProvider": "custom", "selectedModel": _MODEL}
    assert (
        client.put(settings, json={"customRevision": "1" * 32}).json()["error"]["code"] == "assistant_custom_activate"
    )
    old = client.put(_CUSTOM, json=_BODY).json()["revision"]
    assert client.post(_SETUP + "/verify", json={**_VERIFY, "customRevision": old}).status_code == 200
    assert client.put(settings, json={**config, "customRevision": old}).json()["enabled"] is True
    new = client.put(_CUSTOM, json={**_BODY, "baseUrl": "https://new-writer.example/v1"}).json()["revision"]
    assert client.get(settings).json()["selectedProvider"] == "custom"
    assert client.get(settings).json()["enabled"] is False
    assert not client.get(_SETUP, params={"provider": "custom"}).json()["verified"]
    assert _stream(client, model=_MODEL, provider="custom", customRevision=old)[-1]["code"] == "assistant_verify_model"
    assert (
        client.put(settings, json={**config, "customRevision": old}).json()["error"]["code"] == "assistant_verify_model"
    )
    assert client.post(_SETUP + "/verify", json={**_VERIFY, "customRevision": new}).status_code == 200
    assert client.put(settings, json=config).json()["enabled"] is False
    assert _stream(client, model=_MODEL, provider="custom")[-1]["code"] == "assistant_custom_activate"
    assert calls == ["writer.example", "new-writer.example"]
    assert client.put(settings, json={**config, "customRevision": new}).json()["enabled"] is True
    assert _stream(client, model=_MODEL, provider="custom", customRevision=old)[-1]["code"] == "assistant_verify_model"
    assert (
        _stream(client, model=_MODEL, provider="custom", customRevision=new, confirmCustomData=True)[-1]["reply"][
            "content"
        ]
        == "A light shines in the fog."
    )
    assert client.delete(_CUSTOM).status_code == 204
    assert client.get(settings).json()["enabled"] is False


@pytest.mark.parametrize(
    ("value", "canonical"),
    [
        ("http://localhost:1234/v1/", "http://127.0.0.1:1234/v1"),
        ("http://127.0.0.2:4000/v1", "http://127.0.0.2:4000/v1"),
        ("http://[::1]:8000/v1", "http://[::1]:8000/v1"),
        ("https://writer.example/v1", "https://writer.example/v1"),
        ("https://writer.example/v1?", None),
        ("https://writer.example/v1#secret", None),
        ("https://name:key@writer.example/v1", None),
        ("https://@writer.example/v1", None),
        ("https://writer.\nexample/v1", None),
        ("https://writer.example\\gateway/v1", None),
        ("http://writer.example/v1", None),
        ("http://192.168.1.20:4000/v1", None),
        ("http://127.0.0.1:abc/v1", None),
        ("file:///var/model", None),
    ],
)
def test_custom_endpoint_url_validation(client: TestClient, value: str, canonical: str | None) -> None:
    saved = client.put(_CUSTOM, json={**_BODY, "baseUrl": value})
    if canonical is None:
        assert saved.status_code == 422 and value not in saved.text and _KEY not in saved.text
    else:
        assert saved.json()["baseUrl"] == canonical


def test_settings_reject_invalid_fields_and_remain_host_only(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert client.put(_CUSTOM, json={**_BODY, "model": " "}).status_code == 422
    assert client.put(_CUSTOM, json={**_BODY, "model": "first\nsecond"}).status_code == 422
    assert client.put(_CUSTOM, json={**_BODY, "apiKey": "first\nsecond"}).status_code == 422
    assert client.put(_CUSTOM, json={**_BODY, "headers": {"X-Extra": "value"}}).status_code == 422
    monkeypatch.setattr(assistant, "local_peer", lambda *_: False)
    assert client.get(_CUSTOM).status_code == 403
    assert client.put(_CUSTOM, json=_BODY).status_code == 403
    assert client.delete(_CUSTOM).status_code == 403
    assert client.post(_SETUP + "/verify", json=_VERIFY).status_code == 403


def _provider(
    handler: httpx.MockTransport,
    *,
    key: str | None = None,
) -> custom.CustomAssistantProvider:
    connection = custom._Connection(
        base_url=_URL, model=_MODEL, revision="verified", api_key=custom.SecretStr(key) if key is not None else None
    )
    return custom.CustomAssistantProvider(connection, handler)


def _request(**changes: object) -> ModelRequest:
    return ModelRequest(_MODEL, [], expected_digest="verified", **changes)


@pytest.mark.anyio
async def test_plain_json_fallback_and_token_field_compatibility() -> None:
    calls: list[dict[str, object]] = []

    def endpoint(request: httpx.Request) -> httpx.Response:
        assert "Authorization" not in request.headers
        calls.append(json.loads(request.content))
        if len(calls) == 1:
            return httpx.Response(400, json={"error": {"param": "max_tokens", "code": "unsupported_parameter"}})
        return _text("A cloudless night.")

    tokens: list[str] = []
    result = await _provider(httpx.MockTransport(endpoint)).reply(_request(on_token=tokens.append))
    assert result.content == "A cloudless night." and not tokens
    assert calls == [
        {"model": _MODEL, "messages": [], "stream": True, "max_tokens": 2048},
        {"model": _MODEL, "messages": [], "stream": True, "max_completion_tokens": 2048},
    ]


@pytest.mark.parametrize(
    ("response", "message"),
    [
        (httpx.Response(302, headers={"Location": "https://different.example/v1"}), "redirected"),
        (httpx.Response(401, content=_KEY), "denied access"),
        (httpx.Response(402, content=_KEY), "billing or credit limit"),
        (httpx.Response(404), "could not find"),
        (httpx.Response(429), "rate or usage limit"),
        (httpx.Response(500), "HTTP 500"),
        (httpx.Response(400, json={"error": {"param": "model"}}), "HTTP 400"),
        (httpx.Response(400, json={"error": {"param": "max_tokens", "code": "invalid_value"}}), "HTTP 400"),
        (httpx.Response(400, content=_KEY), "HTTP 400"),
        (httpx.Response(200, content=_KEY), "unreadable response"),
        (httpx.Response(200, json=[_KEY]), "unreadable response"),
        (httpx.Response(200, json={"choices": {}}), "Chat Completions reply"),
        (httpx.Response(200, json={"choices": []}), "Chat Completions reply"),
        (httpx.Response(200, json={"choices": ["not a choice"]}), "Chat Completions reply"),
        (_text("  "), "did not return any text"),
        (
            httpx.Response(200, headers={"Content-Type": "text/event-stream"}, content=b'data: {"choices":[{}]}\n'),
            "stopped before finishing",
        ),
    ],
)
@pytest.mark.anyio
async def test_provider_rejects_errors_without_disclosing_upstream_payload(
    response: httpx.Response, message: str
) -> None:
    calls: list[str] = []

    def endpoint(request: httpx.Request) -> httpx.Response:
        calls.append(str(request.url))
        return response

    provider = _provider(httpx.MockTransport(endpoint), key=_KEY)
    with pytest.raises(AppError, match=message) as caught:
        await provider.reply(_request())
    assert _KEY not in caught.value.message
    assert calls == [_URL + "/chat/completions"]


@pytest.mark.parametrize(
    ("error", "code"),
    [(httpx.ConnectError(_KEY), "assistant_custom_unreachable"), (httpx.ReadTimeout(_KEY), "assistant_custom_timeout")],
)
@pytest.mark.anyio
async def test_provider_handles_transport_errors(error: httpx.RequestError, code: str) -> None:
    def endpoint(_: httpx.Request) -> httpx.Response:
        raise error

    with pytest.raises(AppError) as caught:
        await _provider(httpx.MockTransport(endpoint)).reply(_request())
    assert caught.value.code == code and _KEY not in str(caught.value)


@pytest.mark.anyio
async def test_provider_rejects_unverified_requests_and_tool_use() -> None:
    provider = _provider(httpx.MockTransport(lambda _: pytest.fail("Unexpected network request")))
    with pytest.raises(AppError, match="Verify this writing connection"):
        await provider.reply(ModelRequest(_MODEL, [], expected_digest="previous"))
    with pytest.raises(AppError, match="configured for this writing endpoint"):
        provider.inspect("previous")
    with pytest.raises(AppError, match="support writing only"):
        await provider.reply(_request(tools=[{"name": "read"}]))
    cancel = Event()
    cancel.set()
    with pytest.raises(ModelCanceledError):
        await provider.reply(_request(cancel=cancel))


@pytest.mark.anyio
async def test_provider_caps_wire_bytes_and_reply_length(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(custom, "_MAX_REPLY", 5)
    provider = _provider(httpx.MockTransport(lambda _: _text("0123456789")))
    assert (await provider.reply(_request())).content == "01234"
    monkeypatch.setattr(custom, "_MAX_RESPONSE_BYTES", 9)
    with pytest.raises(AppError, match="too much response data"):
        await provider.reply(_request())


@pytest.mark.anyio
async def test_provider_enforces_total_deadline_and_checks_cancellation_during_reads(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    cancel = Event()

    def endpoint(_: httpx.Request) -> httpx.Response:
        cancel.set()
        return _text("Late reply.")

    provider = _provider(httpx.MockTransport(endpoint))
    with pytest.raises(ModelCanceledError):
        await provider.reply(_request(cancel=cancel))

    async def stalled(_: httpx.Request) -> httpx.Response:
        await asyncio.sleep(1)
        return _text("Too late.")

    monkeypatch.setattr(custom, "_REQUEST_SECONDS", 0.02)
    with pytest.raises(AppError, match="took too long"):
        await _provider(httpx.MockTransport(stalled)).reply(_request())


@pytest.mark.anyio
async def test_provider_accepts_stream_with_finish_reason_and_stops_at_the_reply_cap(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def endpoint(_: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            stream=_Fragments(
                b'data: {"choices":[{"delta":{"content":"012345"}}]}\n',
                b'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n',
            ),
            headers={"Content-Type": "text/event-stream"},
        )

    provider = _provider(httpx.MockTransport(endpoint))
    assert (await provider.reply(_request())).content == "012345"
    monkeypatch.setattr(custom, "_MAX_REPLY", 2)
    assert (await provider.reply(_request())).content == "01"
