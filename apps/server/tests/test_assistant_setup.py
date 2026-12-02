# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Protect local assistant setup, verification and action permissions.

Scope: Isolated adapter contracts, a real application tool probe, opt-in history and streams.
Does NOT belong: Installing a vendor executable or downloading model weights.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import time
from collections.abc import Callable
from pathlib import Path
from threading import Event
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from ltts import assistant_setup as setup
from ltts import local_assistant as assistant
from ltts import ollama_provider as ollama
from ltts.container import Services
from ltts.errors import AppError, EngineUnavailableError, InsufficientStorageError
from ltts.jobs import JobCanceledError
from ltts.local_model import LocalModel, LocalRuntime, ModelCanceledError, ModelReply, ModelRequest, ModelToolCall
from ltts.preferences import AssistantVerification

PATH = "/api/local-assistant"
_MODEL = "local:draft"
_DIGEST = "c" * 64


class Provider:
    id = "ollama"
    info = LocalModel(name=_MODEL, digest=_DIGEST, chat=True, streaming=True, tool_calling=True)
    probe = ModelToolCall("app_capabilities", {})
    state: setup.LocalRuntime = LocalRuntime(provider=id, state="ready", models=[info])
    text = "A light turned in the fog."

    def status(self) -> LocalRuntime:
        return self.state

    def inspect(self, model: str) -> LocalModel:
        assert model in (_MODEL, setup._OFFERS[0].name)
        return self.info

    def reply(self, request: ModelRequest) -> ModelReply:
        assert request.model == _MODEL and request.messages
        if request.tools:
            return ModelReply("", (self.probe,))
        if request.on_token:
            request.on_token(self.text)
        return ModelReply(self.text)

    def pull(self, model: str, update: Callable[[dict[str, Any]], None]) -> None:
        update({"status": "downloading", "completed": 100, "total": 500, "digest": _DIGEST})

    def remove(self, model: str) -> None:
        assert model == _MODEL


@pytest.fixture
def provider(monkeypatch: pytest.MonkeyPatch) -> Provider:
    instance = Provider()
    monkeypatch.setattr(assistant, "OllamaProvider", lambda *_: instance)
    return instance


def _stream(client: TestClient, **changes: object) -> list[dict[str, Any]]:
    response = client.post(
        PATH + "/chat/stream",
        json={
            "model": _MODEL,
            "conversationId": "a" * 32,
            "messages": [{"role": "user", "content": "Help with this chapter."}],
            **changes,
        },
    )
    assert response.status_code == 200, response.text
    return [json.loads(item) for item in response.text.splitlines()]


def test_setup_requires_confirm_then_runs_a_real_shared_registry_probe(
    client: TestClient,
    provider: Provider,
) -> None:
    status = client.get(PATH + "/setup").json()
    assert status["runtime"]["state"] == "ready" and status["runtime"]["models"][0]["name"] == _MODEL
    assert all(row["downloadBytes"] and row["diskBytes"] for row in status["recommendations"])
    assert sum(item["recommended"] for item in status["recommendations"]) == 1
    assert client.post(PATH + "/setup/verify", json={"model": _MODEL}).status_code == 422
    verified = client.post(PATH + "/setup/verify", json={"model": _MODEL, "confirm": True}).json()
    assert verified["toolsVerified"] is True
    assert client.get(PATH + "/setup").json()["verified"][0]["digest"] == _DIGEST
    assert client.delete(PATH + "/setup/model").status_code == 422
    removed = client.request("DELETE", PATH + "/setup/model", json={"model": _MODEL, "confirm": True})
    assert removed.status_code == 204
    assert client.get(PATH + "/setup").json()["verified"] == []


def test_writing_only_and_unverified_probe_remain_separate(client: TestClient, provider: Provider) -> None:
    provider.probe = ModelToolCall("app_capabilities", {"extra": "wrong"})
    checked = client.post(PATH + "/setup/verify", json={"model": _MODEL, "confirm": True})
    assert checked.json()["toolsVerified"] is False
    client.put(PATH + "/settings", json={"enabled": True, "allowAppActions": True})
    assert [event["type"] for event in _stream(client)] == ["token", "result"]
    assert _stream(client, useAppTools=True)[-1]["code"] == "assistant_actions_disabled"
    provider.info = provider.info.model_copy(update={"tool_calling": False})
    assert client.post(PATH + "/setup/verify", json={"model": _MODEL, "confirm": True}).json()["toolsVerified"] is False
    provider.text = ""
    assert client.post(PATH + "/setup/verify", json={"model": _MODEL, "confirm": True}).status_code == 400


def test_stream_checks_opt_in_digest_and_permission(client: TestClient, services: Services, provider: Provider) -> None:
    body = {"model": _MODEL, "conversationId": "a" * 32, "messages": [{"role": "user", "content": "Find a book"}]}
    assert client.post(PATH + "/chat/stream", json=body).status_code == 403
    client.put(PATH + "/settings", json={"enabled": True})
    assert _stream(client)[-1]["code"] == "assistant_verify_model"
    services.preferences.save_assistant_verification(
        AssistantVerification(provider="ollama", model=_MODEL, digest=_DIGEST, tools_verified=True)
    )
    assert _stream(client, provider="unavailable")[-1]["code"] == "assistant_provider_unavailable"
    assert _stream(client, useAppTools=True)[-1]["code"] == "assistant_actions_disabled"
    assert _stream(client)[-1]["reply"]["content"] == provider.text
    client.put(PATH + "/settings", json={"enabled": True, "allowAppActions": True})
    tool_stream = _stream(client, useAppTools=True)
    assert tool_stream[0]["type"] == "working"
    assert any(row["tool"] == "app_capabilities" for row in tool_stream[-1]["reply"]["results"])
    with assistant._GENERATING:
        assert _stream(client)[-1]["code"] == "busy"
    provider.info = provider.info.model_copy(update={"digest": "a" * 64})
    assert _stream(client)[-1]["code"] == "assistant_verify_model"


def test_setup_operations_enforce_explicit_consent_and_reuse_provider(
    client: TestClient, provider: Provider, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = []
    monkeypatch.setattr(assistant, "configure_local_only", lambda runtime: calls.append(runtime.id))
    details = client.get(PATH + "/setup/model", params={"model": _MODEL})
    assert details.json()["toolCalling"]
    assert client.post(PATH + "/setup/privacy", json={"confirm": False}).status_code == 422
    assert client.post(PATH + "/setup/privacy", json={"confirm": True}).status_code == 204
    assert calls == ["ollama"]
    body = {"model": _MODEL, "confirm": True}
    assert client.post(PATH + "/setup/download", json=body).json()["error"]["code"] == "model_not_approved"
    assert client.post(PATH + "/setup/verify", json=body).status_code == 200
    assert client.get(PATH + "/setup").json()["verified"][0]["model"] == _MODEL
    with assistant._GENERATING:
        assert client.post(PATH + "/setup/verify", json=body).status_code == 429
        assert client.request("DELETE", PATH + "/setup/model", json=body).status_code == 429
    assert client.request("DELETE", PATH + "/setup/model", json=body).status_code == 204
    assert client.get(PATH + "/setup").json()["verified"] == []
    assert provider.info.name == _MODEL


def test_stream_enforces_model_context_and_hides_unexpected_error_details(
    client: TestClient, services: Services, provider: Provider, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert client.put(PATH + "/settings", json={"enabled": True}).status_code == 200
    services.preferences.save_assistant_verification(
        AssistantVerification(provider="ollama", model=_MODEL, digest=_DIGEST, tools_verified=False)
    )
    provider.info = provider.info.model_copy(update={"context_tokens": 1024})
    limit = _stream(client, messages=[{"role": "user", "content": "a" * 800}])
    assert limit[-1]["code"] == "assistant_context_limit"
    provider.info = provider.info.model_copy(update={"context_tokens": 4096})

    def slow_failure(_: ModelRequest) -> ModelReply:
        time.sleep(0.32)
        raise RuntimeError("private details must not cross the API")

    monkeypatch.setattr(provider, "reply", slow_failure)
    error = _stream(client)[-1]
    assert error["type"] == "error" and error["code"] == "assistant_unavailable"
    assert "private details" not in error["message"]

    def stopped(_: ModelRequest) -> ModelReply:
        raise ModelCanceledError()

    monkeypatch.setattr(provider, "reply", stopped)
    assert _stream(client) == []


def test_tool_confirmation_checks_permissions_and_applies_only_the_server_preview(
    client: TestClient, services: Services, provider: Provider
) -> None:
    endpoint = PATH + "/tools/decision"
    approval = {"conversationId": "a" * 32, "ticket": "b" * 64, "approve": True}
    assert client.post(endpoint, json=approval).json()["error"]["code"] == "assistant_disabled"
    client.put(PATH + "/settings", json={"enabled": True})
    assert client.post(endpoint, json=approval).json()["error"]["code"] == "assistant_actions_disabled"
    client.put(PATH + "/settings", json={"enabled": True, "allowAppActions": True})
    assert client.post(endpoint, json=approval).json()["error"]["code"] == "assistant_action_invalid"

    services.preferences.save_assistant_verification(
        AssistantVerification(provider=provider.id, model=_MODEL, digest=_DIGEST, tools_verified=True)
    )
    provider.probe = ModelToolCall("create_manuscript", {"title": "The Shore"})
    [proposal] = _stream(client, useAppTools=True)[-1]["reply"]["proposals"]
    assert client.get("/api/manuscripts").json() == []
    approval["ticket"] = proposal["ticket"]
    accepted = client.post(endpoint, json=approval).json()
    assert accepted["results"][0]["status"] == "completed"
    assert client.get("/api/manuscripts").json()[0]["title"] == "The Shore"
    assert client.post(endpoint, json=approval).json()["error"]["code"] == "assistant_action_invalid"


def test_chat_is_persisted_only_when_owner_chooses(client: TestClient) -> None:
    endpoint = PATH + "/conversation"
    chat = {"id": "a" * 32, "turns": [{"role": "user", "content": "A local note."}]}
    assert client.put(endpoint, json=chat).json()["turns"] == []
    client.put(PATH + "/settings", json={"rememberChat": True, "showLauncher": False})
    assert client.put(endpoint, json=chat).json() == chat
    assert client.get(endpoint).json() == chat
    rejected = {"id": chat["id"], "turns": [{"role": "user", "content": "x" * 8000}] * 9}
    assert client.put(endpoint, json=rejected).json()["error"]["code"] == "assistant_history_limit"
    assert client.put(endpoint, json={"id": chat["id"], "turns": []}).json()["turns"] == []
    assert client.get(endpoint).json()["turns"] == []
    client.put(PATH + "/settings", json={"rememberChat": False})
    assert client.get(endpoint).json()["turns"] == []


def test_provider_neutral_turn_preserves_the_same_conversation(
    client: TestClient, services: Services, provider: Provider, monkeypatch: pytest.MonkeyPatch
) -> None:
    provider.id = "second-fixture"
    monkeypatch.setattr(assistant, "_provider", lambda name: provider if name == provider.id else pytest.fail(name))
    verification = AssistantVerification(provider=provider.id, model=_MODEL, digest=_DIGEST, tools_verified=True)
    services.preferences.save_assistant_verification(verification)
    config = {"enabled": True, "rememberChat": True, "allowAppActions": True}
    assert client.put(PATH + "/settings", json=config).status_code == 200
    conversation = {"id": "a" * 32, "turns": [{"role": "user", "content": "Continue the lighthouse scene."}]}
    assert client.put(PATH + "/conversation", json=conversation).json() == conversation
    assert _stream(client, provider=provider.id)[-1]["reply"]["content"] == provider.text
    assert _stream(client, provider=provider.id, useAppTools=True)[0]["type"] == "working"
    assert client.get(PATH + "/conversation").json() == conversation


def test_unidentified_model_can_write_but_never_receives_app_actions(client: TestClient, provider: Provider) -> None:
    provider.info = provider.info.model_copy(update={"digest": None})
    check = client.post(PATH + "/setup/verify", json={"model": _MODEL, "confirm": True}).json()
    assert check["model"]["digest"] is None and check["toolsVerified"] is False
    assert client.put(PATH + "/settings", json={"enabled": True, "allowAppActions": True}).status_code == 200
    assert _stream(client)[-1]["reply"]["content"] == provider.text
    assert _stream(client, useAppTools=True)[-1]["code"] == "assistant_actions_disabled"


def test_tool_verification_requires_one_tool_call_and_live_capability(
    client: TestClient, services: Services, provider: Provider, monkeypatch: pytest.MonkeyPatch
) -> None:
    reply = provider.reply
    monkeypatch.setattr(provider, "reply", lambda request: ModelReply("No tool.") if request.tools else reply(request))
    verified = client.post(PATH + "/setup/verify", json={"model": _MODEL, "confirm": True}).json()
    assert verified["toolsVerified"] is False
    services.preferences.save_assistant_verification(
        AssistantVerification(provider=provider.id, model=_MODEL, digest=_DIGEST, tools_verified=True)
    )
    provider.info = provider.info.model_copy(update={"tool_calling": False})
    client.put(PATH + "/settings", json={"enabled": True, "allowAppActions": True})
    assert _stream(client, useAppTools=True)[-1]["code"] == "assistant_actions_disabled"


def test_stream_closure_cancels_an_in_flight_turn_and_omits_the_orphaned_result(
    services: Services, provider: Provider, monkeypatch: pytest.MonkeyPatch
) -> None:
    canceled = Event()
    services.preferences.save_assistant_verification(
        AssistantVerification(provider=provider.id, model=_MODEL, digest=_DIGEST, tools_verified=False)
    )
    messages = [{"role": "user", "content": "Continue the scene."}]
    body = assistant.LocalAssistantTurn(model=_MODEL, conversation_id="a" * 32, messages=messages)

    def streaming(request: ModelRequest) -> ModelReply:
        assert request.on_token is not None and request.cancel is not None
        request.on_token("The light went out.")
        assert request.cancel.wait(3), "The stream closed without signaling the worker."
        canceled.set()
        return ModelReply("This reply completed after cancellation.")

    monkeypatch.setattr(provider, "reply", streaming)

    async def close_turn() -> None:
        stream = assistant._stream_turn(body, services, messages)
        first = await anext(stream)
        assert json.loads(first) == {"type": "token", "text": "The light went out."}
        await stream.aclose()

    asyncio.run(close_turn())
    assert canceled.wait(3)
    assert assistant._GENERATING.acquire(timeout=3), "The canceled request held the generation lock."
    assistant._GENERATING.release()

    stopped = Event()
    stopped.set()
    with pytest.raises(ModelCanceledError):
        assistant._generate_turn(body, services, messages, stopped, lambda _: pytest.fail("Turn continued after stop"))


def test_cloud_configuration_preserves_settings_and_declines_invalid_input(tmp_path: Path, provider: Provider) -> None:
    path = tmp_path / "server.json"
    provider.state = LocalRuntime(provider="ollama", state="cloud_enabled")
    path.write_text('{"unrelated":42}', encoding="utf-8")
    setup.configure_local_only(provider, tmp_path)
    assert json.loads(path.read_text(encoding="utf-8")) == {"unrelated": 42, "disable_ollama_cloud": True}
    path.write_bytes(b"[]")
    with pytest.raises(AppError, match="safely"):
        setup.configure_local_only(provider, tmp_path)
    assert path.read_bytes() == b"[]"
    path.write_bytes(b" " * 65_537)
    with pytest.raises(AppError, match="safely"):
        setup.configure_local_only(provider, tmp_path)
    path.unlink()
    setup.configure_local_only(provider, tmp_path)
    assert json.loads(path.read_text(encoding="utf-8")) == {"disable_ollama_cloud": True}
    provider.state = LocalRuntime(provider="ollama", state="ready")
    with pytest.raises(AppError, match="Start Ollama"):
        setup.configure_local_only(provider, tmp_path)


def test_cloud_configuration_rejects_redirected_paths_and_preserves_concurrent_edits(
    tmp_path: Path, provider: Provider, monkeypatch: pytest.MonkeyPatch
) -> None:
    provider.state = LocalRuntime(provider="ollama", state="cloud_enabled")
    monkeypatch.setattr(setup.Path, "home", lambda: tmp_path)
    folder = tmp_path / ".ollama"
    setup.configure_local_only(provider)
    path = folder / "server.json"
    assert json.loads(path.read_text(encoding="utf-8"))["disable_ollama_cloud"] is True

    with monkeypatch.context() as redirects:
        redirects.setattr(setup.Path, "is_junction", lambda self: self == folder)
        with pytest.raises(AppError, match="redirected"):
            setup.configure_local_only(provider, folder)

    path.unlink()
    path.mkdir()
    with pytest.raises(AppError, match="safely"):
        setup.configure_local_only(provider, folder)
    path.rmdir()
    path.write_text('{"existing":true}', encoding="utf-8")
    read = setup._settings_bytes

    def read_then_change(file: Path) -> bytes | None:
        stored = read(file)
        if stored == b'{"existing":true}':
            file.write_text('{"elsewhere":42}', encoding="utf-8")
        return stored

    monkeypatch.setattr(setup, "_settings_bytes", read_then_change)
    with pytest.raises(AppError, match="safely"):
        setup.configure_local_only(provider, folder)
    assert json.loads(path.read_text(encoding="utf-8")) == {"elsewhere": 42}
    assert list(folder.iterdir()) == [path]


@pytest.mark.parametrize(
    ("ram", "vram", "cores", "model"),
    [
        (2_000_000_000, 8_192, 16, "qwen3:1.7b"),
        (8_000_000_000, None, None, "qwen3:1.7b"),
        (8_000_000_000, None, 12, "qwen3:4b"),
        (8_000_000_000, 6_144, 8, "qwen3:4b"),
    ],
)
def test_hardware_recommendation_needs_memory_and_gpu_or_cpu_capacity(
    ram: int, vram: int | None, cores: int | None, model: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(setup.psutil, "virtual_memory", lambda: SimpleNamespace(available=ram))
    monkeypatch.setattr(setup.psutil, "cpu_count", lambda **_: cores)
    monkeypatch.setattr(setup, "detect_gpus", lambda: [SimpleNamespace(available_memory_mb=vram)])
    assert [offer.name for offer in setup.recommendations() if offer.recommended] == [model]


def test_catalog_gates_download_and_verifies_completed_digest(
    provider: Provider,
    services: Services,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with pytest.raises(AppError, match="suggested"):
        setup.start_download(services, provider, "other:latest")
    approved = setup._OFFERS[0]
    provider.state = LocalRuntime(provider="ollama", state="not_running")
    with pytest.raises(AppError, match="local-only"):
        setup.start_download(services, provider, approved.name)
    provider.state = LocalRuntime(provider="ollama", state="ready")
    monkeypatch.setattr(setup, "_manifest_matches", lambda name: name == approved.name)
    provider.info = LocalModel(name=approved.name, digest=setup._DIGESTS[approved.name])
    updates: list[tuple[float, str]] = []
    pull = provider.pull

    def progress(model: str, update: Callable[[dict[str, Any]], None]) -> None:
        pull(model, update)
        update({"digest": "bad", "completed": True, "total": 500})
        update({"digest": "bad", "completed": 3, "total": False})
        update({"completed": 100, "total": 500})
        update({"digest": "layer", "completed": approved.download_bytes + 100, "total": approved.download_bytes})

    monkeypatch.setattr(provider, "pull", progress)
    ctx = SimpleNamespace(check=lambda: None, update=lambda amount, message: updates.append((amount, message)))
    assert setup._download(ctx, provider, approved)["model"] == approved.name
    assert updates[0][0] > 0
    assert updates[:4] == [updates[0]] * 4
    assert updates[-1] == (0.98, "Verifying model…")
    provider.info = provider.info.model_copy(update={"digest": "wrong"})
    with pytest.raises(AppError, match="approved manifest"):
        setup._download(ctx, provider, approved)


def test_download_preflight_checks_the_pinned_official_manifest(monkeypatch: pytest.MonkeyPatch) -> None:
    client_factory = httpx.Client
    model = setup._OFFERS[0].name
    manifest = b'{"schemaVersion":2}'
    monkeypatch.setitem(setup._DIGESTS, model, hashlib.sha256(manifest).hexdigest())
    states = iter([httpx.Response(200, content=manifest), httpx.Response(200, content=b"x" * 16_385), 302])

    def respond(request: httpx.Request) -> httpx.Response:
        assert request.url.host == "registry.ollama.ai"
        assert request.url.path == "/v2/library/qwen3/manifests/1.7b"
        assert request.headers["Accept"] == "application/vnd.docker.distribution.manifest.v2+json"
        response = next(states)
        if response == 302:
            return httpx.Response(302, headers={"Location": "https://unapproved.invalid"})
        assert isinstance(response, httpx.Response)
        return response

    def factory(**options: Any) -> httpx.Client:
        assert options["trust_env"] is False and options["follow_redirects"] is False
        return client_factory(transport=httpx.MockTransport(respond), **options)

    monkeypatch.setattr(setup.httpx, "Client", factory)
    setup._manifest_matches(model)
    with pytest.raises(AppError, match="official model has changed"):
        setup._manifest_matches(model)
    with pytest.raises(EngineUnavailableError, match="official Ollama registry"):
        setup._manifest_matches(model)


def test_cancel_while_verifying_the_manifest_never_starts_ollama_pull(
    provider: Provider, monkeypatch: pytest.MonkeyPatch
) -> None:
    canceled = Event()

    def check() -> None:
        if canceled.is_set():
            raise JobCanceledError()

    monkeypatch.setattr(setup, "_manifest_matches", lambda _: canceled.set())
    monkeypatch.setattr(provider, "pull", lambda *_: pytest.fail("Canceled request started a download"))
    context = SimpleNamespace(check=check)
    with pytest.raises(JobCanceledError):
        setup._download(context, provider, setup._OFFERS[0])


def test_download_stops_for_insufficient_disk_and_uses_existing_job_manager(
    provider: Provider, services: Services, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    offer = setup._OFFERS[0]
    installed = LocalModel(name=offer.name)
    provider.state = LocalRuntime(provider="ollama", state="ready", models=[installed])
    with pytest.raises(AppError, match="already installed"):
        setup.start_download(services, provider, offer.name)
    provider.state = LocalRuntime(provider="ollama", state="ready")
    monkeypatch.setenv("OLLAMA_MODELS", str(tmp_path))
    monkeypatch.setattr(setup.shutil, "disk_usage", lambda _: SimpleNamespace(free=1))
    with pytest.raises(InsufficientStorageError, match="Free some space"):
        setup.start_download(services, provider, offer.name)
    monkeypatch.setattr(setup.shutil, "disk_usage", lambda _: SimpleNamespace(free=offer.disk_bytes))
    monkeypatch.setattr(setup, "_manifest_matches", lambda _: None)
    provider.info = LocalModel(name=offer.name, digest=setup._DIGESTS[offer.name])
    job = setup.start_download(services, provider, offer.name)
    assert job.kind == setup.DOWNLOAD_KIND
    assert job.payload == {"model": offer.name, "key": "ollama"}


def test_streaming_provider_cancels_after_first_token(monkeypatch: pytest.MonkeyPatch) -> None:
    def respond(request: httpx.Request) -> httpx.Response:
        return {
            "/api/status": httpx.Response(200, json={"cloud": {"disabled": True}}),
            "/api/tags": httpx.Response(200, json={"models": [{"name": _MODEL}]}),
            "/api/show": httpx.Response(200, json={"capabilities": ["completion"]}),
            "/api/chat": httpx.Response(
                200, content=b'{"message":{"content":"Hello"}}\n{"message":{"content":" next"}}\n'
            ),
        }[request.url.path]

    monkeypatch.setattr(ollama, "network_exposed", lambda: False)
    adapter = ollama.OllamaProvider(
        lambda: httpx.Client(base_url=ollama.OLLAMA_ORIGIN, transport=httpx.MockTransport(respond))
    )
    cancel = Event()
    with pytest.raises(ModelCanceledError):
        adapter.reply(
            ModelRequest(_MODEL, [{"role": "user", "content": "Hello"}], cancel=cancel, on_token=lambda _: cancel.set())
        )
