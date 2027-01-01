# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Exercise agent route parity and protected synthetic recovery through native HTTP.

Scope: Catalog contracts, every registered action's authentication, and substantive recovery workflows.
Does NOT belong: Real user data, installed Windows rollback, or hosted model acceptance.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, cast

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from ltts.agent.capabilities import dispositions, inventory, main
from ltts.agent.operation_map import OPERATIONS
from ltts.agent.operations import PARAMETER, PREFIX, operation_routes
from ltts.app import _register_routes

ACTIONS = f"{PREFIX}/actions"


def test_inventory_matches_live_catalog_and_mounted_handlers(agent_client: TestClient) -> None:
    app = cast(FastAPI, agent_client.app)
    routers = _register_routes(FastAPI())
    report = inventory(app, routers)
    native = operation_routes((app.router,))
    sources = operation_routes(routers)
    live = agent_client.get(f"{PREFIX}/operations").json()["operations"]
    assert report["operationCount"] == len(live) == len(OPERATIONS)
    assert len({item["name"] for item in live}) == len(live)
    for item, browser in zip(report["operations"], live, strict=True):
        assert all(item[k] == v for k, v in browser.items())
        source = sources[item["sourceRoute"], item["method"]]
        alias = native[item["nativeRoute"], item["method"]]
        assert alias.endpoint is source.endpoint
        assert alias.status_code == source.status_code
        assert alias.response_model is source.response_model
        assert alias.response_class is source.response_class
        assert alias.response_model_exclude_none == source.response_model_exclude_none
        assert item["inputSchema"]["type"] == "object"
        assert item["outputSchema"] and item["nativeSuccessResponses"]
        assert item["cli"] and item["mcp"]
    paths = {f"{item['method']} {item['route']}" for item in report["routeDispositions"]}
    assert "POST /share-target" in paths
    assert "POST /api/recovery/manuscripts/choose-directory" in paths
    assert "POST /api/documents/{document_id}/narration-rules/preview" in paths


def test_dispositions_fail_when_routes_change_without_review() -> None:
    with pytest.raises(ValueError, match=r"Missing automation dispositions:.*NEW /api/test"):
        dispositions([("/api/test", "NEW")], [])
    with pytest.raises(ValueError, match=r"Stale dispositions:.*POST /share-target"):
        dispositions([], [])


def test_inventory_command_prints_json_with_self_contained_schemas(capsys: pytest.CaptureFixture[str]) -> None:
    main()
    written = capsys.readouterr().out
    report = json.loads(written)
    assert "#/components/schemas/" not in written
    operations = {item["name"]: item for item in report["operations"]}
    queue = operations["exports_queue"]
    assert queue["access"] == "read"
    timing = queue["outputSchema"]["$defs"]["ExportTimingOut"]["properties"]
    assert {"elapsedS", "chapterRemainingS", "queueRemainingS"} <= timing.keys()
    manuscript = operations["manuscripts_update"]
    assert manuscript["inputSchema"]["properties"]["query"]["properties"]["protect_previous"]["type"] == "boolean"
    assert manuscript["outputSchema"]["$ref"] == "#/$defs/Manuscript"
    assert operations["recovery_download_archive"]["outputSchema"]["required"] == ["output", "bytes", "mediaType"]


def test_every_action_routes_to_native_authentication(agent_client: TestClient) -> None:
    listed = agent_client.get(f"{PREFIX}/operations").json()["operations"]
    for item in listed:
        path = PARAMETER.sub("probe", PREFIX + item["route"])
        response = agent_client.request(item["method"], path, headers={"Authorization": ""})
        assert response.status_code == 401, (item["name"], path, response.status_code)
        if item["access"] == "confirm":
            refused = agent_client.request(item["method"], path, headers=_confirm("unrelated_operation"))
            assert refused.status_code == 403, (item["name"], path, refused.status_code)
            assert refused.json()["error"]["code"] == "operation_confirmation_required"


def _confirm(name: str) -> dict[str, str]:
    return {"X-LTTS-Confirm-Operation": name}


def _write(original: dict[str, Any], text: str) -> dict[str, Any]:
    return {
        "title": original["title"],
        "author": "Synthetic narrator",
        "revision": original["revision"],
        "chapters": [{**original["chapters"][0], "text": text}],
    }


def test_agent_write_and_recover_preserves_newer_manuscript(agent_client: TestClient) -> None:
    start = agent_client.post(f"{ACTIONS}/manuscripts_create", json={"title": "Synthetic harbor draft"})
    assert start.status_code == 201
    first = start.json()
    document_id = first["id"]
    write = f"{ACTIONS}/manuscripts_update/{document_id}"
    approved = _confirm("manuscripts_update")
    draft = agent_client.put(write, json=_write(first, "An earlier draft. A lantern in the harbor."), headers=approved)
    assert draft.status_code == 200
    earlier = draft.json()
    update = _write(earlier, "A newer draft.")
    latest = agent_client.put(write, params={"protect_previous": True}, json=update, headers=approved)
    assert latest.status_code == 200
    assert agent_client.put(write, json=update, headers=approved).json()["error"]["code"] == "manuscript_changed"
    assert agent_client.get(f"{ACTIONS}/manuscripts_get/{document_id}").json() == latest.json()
    revisions = agent_client.get(f"{ACTIONS}/manuscripts_revisions/{document_id}").json()
    assert [item["revision"] for item in revisions][:2] == [latest.json()["revision"], earlier["revision"]]
    assert agent_client.get(f"{ACTIONS}/manuscripts_revision/{document_id}/{earlier['revision']}").json() == earlier

    made = agent_client.post(
        f"{ACTIONS}/manuscript_backups_create",
        json={"manuscriptId": document_id},
        headers=_confirm("manuscript_backups_create"),
    )
    assert made.status_code == 200
    listed = agent_client.get(f"{ACTIONS}/manuscript_backups_list").json()
    archived = next(
        item["id"] for item in listed if item["manuscriptId"] == document_id and item["revision"] == earlier["revision"]
    )
    assert agent_client.get(f"{ACTIONS}/manuscript_backups_preview/{archived}").json() == earlier
    restore = f"{ACTIONS}/manuscript_backups_restore/{archived}"
    assert agent_client.post(restore).status_code == 403
    recovered = agent_client.post(restore, headers=_confirm("manuscript_backups_restore"))
    assert recovered.status_code == 201
    assert recovered.json()["id"] != document_id
    assert recovered.json()["chapters"] == earlier["chapters"]
    assert agent_client.get(f"{ACTIONS}/manuscripts_get/{document_id}").json() == latest.json()


def test_agent_portable_recovery_restores_separate_library(agent_client: TestClient) -> None:
    operation = "recovery_create_archive"
    created = agent_client.post(f"{ACTIONS}/{operation}", json={"scope": "essential"}, headers=_confirm(operation))
    assert created.status_code == 201
    archive_id = created.json()["id"]
    operation = "recovery_download_archive"
    exported = agent_client.get(f"{ACTIONS}/{operation}/{archive_id}", headers=_confirm(operation))
    assert exported.status_code == 200 and exported.content.startswith(b"PK")
    operation = "recovery_restore_uploaded_copy"
    restored = agent_client.post(f"{ACTIONS}/{operation}", content=exported.content, headers=_confirm(operation))
    assert restored.status_code == 201
    assert Path(restored.json()["directory"]).is_dir()
    listed = agent_client.get(f"{ACTIONS}/recovery_archives").json()
    assert [item["id"] for item in listed] == [archive_id]
