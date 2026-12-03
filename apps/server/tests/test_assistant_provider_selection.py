# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Exercise provider selection without changing the assistant's conversation or permissions.

Scope: Alternate provider setup metadata, model verification, writing chat, and retained history.
Does NOT belong: Installing or running optional runtimes in the unit test suite.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from ltts import local_assistant as assistant
from ltts.container import Services
from ltts.local_model import LocalRuntime
from ltts.preferences import AssistantVerification
from test_assistant_setup import _DIGEST, _MODEL, PATH, Provider, _stream


def test_provider_neutral_turn_preserves_the_same_conversation(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    provider = Provider()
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


def test_llama_cpp_provides_writing_with_no_managed_download_or_model_tools(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    provider = Provider()
    provider.id = "llama-cpp"
    provider.info = provider.info.model_copy(update={"tool_calling": False})
    provider.state = LocalRuntime(provider=provider.id, state="ready", models=[provider.info])
    monkeypatch.setattr(assistant, "LlamaCppProvider", lambda: provider)
    selected = {"provider": provider.id}
    status = client.get(PATH + "/setup", params=selected).json()
    assert status["runtime"]["provider"] == "llama-cpp" and status["recommendations"] == []
    assert status["activeDownload"] is None and "/llama.cpp/" in status["installerUrl"]
    details = client.get(PATH + "/setup/model", params={"model": _MODEL, **selected}).json()
    assert details["chat"] and not details["toolCalling"]
    checked = client.post(PATH + "/setup/verify", json={"model": _MODEL, "confirm": True, **selected})
    assert checked.status_code == 200 and not checked.json()["toolsVerified"]
    config = {"enabled": True, "allowAppActions": True, "selectedProvider": provider.id, "selectedModel": _MODEL}
    assert client.put(PATH + "/settings", json=config).json()["selectedProvider"] == provider.id
    assert _stream(client, **selected)[-1]["reply"]["content"] == provider.text
    assert _stream(client, useAppTools=True, **selected)[-1]["code"] == "assistant_actions_disabled"
    assert client.get(PATH + "/setup", params={"provider": "unknown"}).status_code == 422
