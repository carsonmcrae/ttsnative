# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify the Settings checkpoint workflow without modifying any real library.

Scope: Explicit local-only access, damaged or incompatible snapshots and fail-closed restoration.
Does NOT belong: Starting an installer or verifying a user's own backup.
"""

from __future__ import annotations

import json
import shutil
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from ltts import recovery_router, recovery_sqlite
from ltts.container import Services
from ltts.db import MIGRATIONS
from ltts.recovery_sqlite import DATABASE

ROOT = "/api/recovery"


def test_settings_restores_a_separate_library(client: TestClient, services: Services) -> None:
    def other_bytes() -> int:
        overview = client.get("/api/system/storage").json()
        return next(row["bytes"] for row in overview["categories"] if row["category"] == "other")

    assert client.get(ROOT).json() == []
    with services.db.connect() as db:
        db.execute("INSERT INTO preferences VALUES('custom', '1.25')")
    before_checkpoint = other_bytes()
    saved = client.post(ROOT)
    assert saved.status_code == 201
    after_checkpoint = other_bytes()
    assert after_checkpoint > before_checkpoint
    record = saved.json()
    assert client.get(ROOT).json() == [record]
    item = ROOT + "/" + record["id"]
    assert client.post(item + "/verify").json() == record
    with services.db.connect() as db:
        db.execute("UPDATE preferences SET value_json='1.5' WHERE key='custom'")
    recovered = client.post(item + "/restore-copy")
    assert recovered.status_code == 201
    assert other_bytes() > after_checkpoint
    restored = Path(recovered.json()["directory"]) / DATABASE
    with closing(sqlite3.connect(restored)) as db:
        assert db.execute("SELECT value_json FROM preferences WHERE key='custom'").fetchone() == ("1.25",)
    with services.db.connect() as current:
        assert current.execute("SELECT value_json FROM preferences WHERE key='custom'").fetchone()[0] == "1.5"
    assert client.get(ROOT).json() == [record]


@pytest.mark.parametrize("damage", ["missing-db", "bytes", "missing-manifest", "version", "oversize", "bad-json"])
def test_damaged_items_are_refused(client: TestClient, services: Services, damage: str) -> None:
    item = client.post(ROOT).json()
    folder = services.db.path.parent / "recovery" / item["id"]
    manifest = folder / "manifest.json"
    match damage:
        case "missing-db":
            (folder / DATABASE).unlink()
        case "bytes":
            (folder / DATABASE).write_bytes(b"simulated failure")
        case "missing-manifest":
            manifest.unlink()
        case "version":
            report = json.loads(manifest.read_text())
            report["sourceSchema"] = len(MIGRATIONS) + 1
            manifest.write_text(json.dumps(report))
        case "oversize":
            manifest.write_bytes(b"a" * 4097)
        case "bad-json":
            manifest.write_text("[")
    [record] = client.get(ROOT).json()
    assert record["compatible"] is (damage in {"missing-db", "bytes"})
    assert client.post(f"{ROOT}/{item['id']}/restore-copy").status_code == 409
    assert not list(folder.parent.glob("restored-*"))


def test_unknown_id_and_network_access(client: TestClient, services: Services) -> None:
    assert client.post(f"{ROOT}/schema-1-{'a' * 32}/verify").status_code == 404
    assert client.post(ROOT + "/unknown/verify").status_code == 422
    services.settings.allow_network = True
    services.settings.access_token = "synthetic-integration-test-token"
    with TestClient(
        client.app,
        client=("192.168.1.21", 3400),
        headers={
            "X-LTTS-Client": "web",
            "Authorization": "Bearer synthetic-integration-test-token",
        },
    ) as remote:
        assert remote.post(ROOT).status_code == 403


def test_redirected_recovery_location_is_refused(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = services.db.path.parent / "recovery"
    original = Path.resolve
    monkeypatch.setattr(Path, "resolve", lambda path: root.with_name("elsewhere") if path == root else original(path))
    assert client.get(ROOT).status_code == 409
    assert client.post(ROOT).status_code == 409


def test_checkpoint_lookup_only_accepts_existing_managed_directories(client: TestClient, services: Services) -> None:
    saved = client.post(ROOT).json()
    root = services.db.path.parent / "recovery"
    (root / "schema-not-a-checkpoint").mkdir()
    unlisted = "schema-1-" + "e" * 32
    (root / unlisted).touch()
    assert client.post(f"{ROOT}/{unlisted}/verify").status_code == 404
    assert client.post(f"{ROOT}/{saved['id']}/verify").json() == saved
    assert client.get(ROOT).json() == [saved]


def test_local_recovery_refuses_a_reparse_point_even_if_its_path_resolves_normally(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    (services.db.path.parent / "recovery").mkdir()
    monkeypatch.setattr(recovery_router, "linked", lambda _: True)
    monkeypatch.setattr(recovery_sqlite, "linked", lambda _: True)
    assert client.get(ROOT).json()["error"]["code"] == "invalid_checkpoint"
    assert client.post(ROOT).json()["error"]["code"] == "checkpoint_redirected"


def test_partial_restored_copy_is_never_published(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    item = client.post(ROOT).json()
    root = services.db.path.parent / "recovery"
    monkeypatch.setattr(shutil, "copyfile", lambda _, dst: dst.write_bytes(b"interrupted copy"))
    response = client.post(f"{ROOT}/{item['id']}/restore-copy")
    assert response.json()["error"]["code"] == "checkpoint_checksum"
    assert list(root.iterdir()) == [root / item["id"]]
