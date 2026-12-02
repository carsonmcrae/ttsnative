# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify installed-trial fixture tooling against an isolated running application and restored library.

Scope: Synthetic documents, linked rows, decoded WAVs, paused export parts and candidate-only media.
Does NOT belong: Substituting this source run for installed Windows acceptance evidence.
"""

from importlib import import_module
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from conftest import FakeEngine
from ltts.app import create_app
from ltts.config import Settings
from ltts.container import build_services


def _api(client: TestClient) -> Any:
    def request(path: str, method: str = "GET", body: Any = None, binary: bool = False) -> Any:
        if isinstance(body, bytes):
            response = client.request(method, "/api" + path, content=body)
        else:
            response = client.request(method, "/api" + path, json=body)
        assert response.is_success, (path, response.text)
        return response.content if binary else response.json() if response.content else None

    return request


def test_captured_library_is_usable_after_complete_restore(
    settings: Settings, loopback_client: TestClient, engines: dict[str, FakeEngine], monkeypatch: pytest.MonkeyPatch
) -> None:
    root = Path(__file__).resolve().parents[3]
    monkeypatch.syspath_prepend(str(root / "scripts" / "desktop"))
    fixture = import_module("preservation_fixture")
    inventory = import_module("preservation_inventory")
    monkeypatch.setattr(fixture, "VOICE", "kokoro:alpha")
    api = _api(loopback_client)
    ids = fixture.seed(api, root / "tests" / "fixtures" / "documents", 16)
    ids.update(fixture.extend(api))
    functional = fixture.exercise(api, ids)
    history = api("/exports/document-history")
    assert len(history) == 1 and history[0]["documentId"] == ids["modernDocument"]
    before = inventory.inventory(settings.data_dir, modern=True)
    archive = api("/recovery/archives", "POST", {"scope": "complete"})["id"]
    api("/recovery/archives/" + archive + "/verify", "POST")
    restored = Path(api("/recovery/archives/" + archive + "/restore-copy", "POST")["directory"])
    assert fixture.exercise(api, ids) == functional
    assert api("/exports/document-history") == history
    after = inventory.inventory(settings.data_dir, before, modern=True)
    copy = inventory.inventory(restored, before, modern=True)
    inventory.compare(before, after, copy)
    part = next((restored / "exports" / ids["paused"] / "parts").glob("*.flac"))
    original = part.read_bytes()
    part.write_bytes(b"lost saved audio")
    damaged = inventory.inventory(restored, before, modern=True)
    with pytest.raises(ValueError, match="Changed after restore: export-workspace"):
        inventory.compare(before, after, damaged)
    part.write_bytes(original)

    recovered = Settings.model_validate(settings.model_dump() | {"data_dir": restored})
    services = build_services(recovered, isolate_extraction=False, engine_factory=lambda _s, _m: list(engines.values()))
    with TestClient(
        create_app(recovered, services=services), client=("127.0.0.1", 50000), headers={"x-ltts-client": "test"}
    ) as reopened:
        restored_api = _api(reopened)
        assert restored_api("/exports/document-history") == history
        assert fixture.exercise(restored_api, ids, restored=True) == functional
        assert restored_api("/exports/document-history") == history
