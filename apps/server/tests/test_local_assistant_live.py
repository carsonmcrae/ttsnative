# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Exercise the assistant with a real, already-installed local model.

Scope: Owner opt-in, local generation, real tool invocation, and proposal approval in a test library.
Does NOT belong: Downloading models, touching the active library, or replacing the mocked suite.
"""

from __future__ import annotations

import json
import os
from typing import Any

import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.inference
_MODEL = os.environ.get("LTTS_ASSISTANT_LIVE_MODEL")
_API = "/api/local-assistant"
_TITLE = "Lanterns Above the Harbor"
_CONVERSATION = "c" * 32


def _turn(client: TestClient, model: str, request: str, *, tools: bool) -> dict[str, Any]:
    response = client.post(
        _API + "/chat/stream",
        json={
            "model": model,
            "conversationId": _CONVERSATION,
            "useAppTools": tools,
            "messages": [{"role": "user", "content": request}],
        },
    )
    assert response.status_code == 200, response.text
    events = [json.loads(line) for line in response.text.splitlines()]
    assert events[-1]["type"] == "result", events[-1]
    return events[-1]["reply"]


def test_live_local_model_writes_and_proposes_an_actual_manuscript(client: TestClient) -> None:
    if not _MODEL:
        pytest.skip("Set LTTS_ASSISTANT_LIVE_MODEL to an installed local model with app-tool support.")
    setup = client.get(_API + "/setup").json()
    assert setup["runtime"]["state"] == "ready"
    assert any(item["name"] == _MODEL for item in setup["runtime"]["models"])
    tested = client.post(_API + "/setup/verify", json={"model": _MODEL, "confirm": True})
    assert tested.status_code == 200, tested.text
    assert tested.json()["toolsVerified"] is True

    settings = client.put(_API + "/settings", json={"enabled": True, "allowAppActions": True})
    assert settings.status_code == 200
    writing = _turn(client, _MODEL, "Write one brief sentence about a lantern in a harbor.", tools=False)
    assert writing["content"].strip() and not writing["proposals"]
    proposed = _turn(
        client, _MODEL, f'Use create_manuscript to create a blank manuscript titled "{_TITLE}".', tools=True
    )
    assert len(proposed["proposals"]) == 1
    proposal = proposed["proposals"][0]
    assert proposal["tool"] == "create_manuscript"
    assert proposal["title"] == f"Create {_TITLE}"
    assert "one empty chapter" in proposal["preview"]
    assert client.get("/api/manuscripts").json() == []
    choice = {"conversationId": _CONVERSATION, "ticket": proposal["ticket"], "approve": True}
    approved = client.post(_API + "/tools/decision", json=choice)
    assert approved.status_code == 200, approved.text
    assert approved.json()["results"][0]["status"] == "completed"
    assert [draft["title"] for draft in client.get("/api/manuscripts").json()] == [_TITLE]
    assert client.post(_API + "/tools/decision", json=choice).status_code >= 400
