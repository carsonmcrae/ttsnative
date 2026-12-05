# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify automatic Direct update backups remain identifiable and recoverable.

Scope: ZIP compatibility, local tracking metadata, verified rotation, and preservation on failure.
Does NOT belong: Windows installer admission or unrelated portable backup formats.
"""

from __future__ import annotations

import json
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import pytest
from fastapi.testclient import TestClient

from ltts import recovery_portable_router, recovery_update_backups
from ltts.container import Services
from ltts.errors import ConflictError
from ltts.recovery_portable import MANIFEST

ROUTE = "/api/recovery/archives"
PRE_UPDATE = {"scope": "complete", "origin": "pre-update"}


def test_automatic_backup_is_identified_and_restorable(client: TestClient, services: Services) -> None:
    services.settings.build_version = "2.6.0"
    incomplete = client.post(ROUTE, json={"scope": "essential", "origin": "pre-update"})
    assert incomplete.status_code == 409 and incomplete.json()["error"]["code"] == "backup_incomplete"
    assert client.post(ROUTE, json={"scope": "complete", "origin": "unknown"}).status_code == 422
    export = services.db.path.parent / "exports/final/book.mp3"
    export.parent.mkdir(parents=True)
    export.write_bytes(b"saved audio")
    created = client.post(ROUTE, json=PRE_UPDATE)
    assert created.status_code == 201
    saved = created.json()
    assert saved["origin"] == "pre-update"
    assert saved["sourceVersion"] == "2.6.0"
    assert saved["createdAt"]
    assert client.get(ROUTE).json() == [saved]
    item = f"{ROUTE}/{saved['id']}"
    assert client.post(item + "/verify").json() == saved
    with ZipFile(BytesIO(client.get(item + "/download").content)) as zipped:
        manifest = json.loads(zipped.read(MANIFEST))
        assert manifest["format"] == 1 and "origin" not in manifest
    restored = client.post(item + "/restore-copy")
    assert restored.status_code == 201
    folder = Path(restored.json()["directory"])
    assert (folder / "exports/final/book.mp3").read_bytes() == b"saved audio"
    assert client.delete(item).status_code == 204
    portable = services.db.path.parent / "recovery" / "portable"
    assert not list(portable.iterdir())


def test_rotation_preserves_manual_unknown_changed_and_external_backups(
    client: TestClient, services: Services, tmp_path: Path
) -> None:
    def create(body: dict[str, str]) -> str:
        response = client.post(ROUTE, json=body)
        assert response.status_code == 201, response.text
        return response.json()["id"]

    manual = create({"scope": "complete"})
    portable = services.db.path.parent / "recovery" / "portable"
    unknown = portable / ("1" * 32 + ".zip")
    unknown.write_bytes((portable / f"{manual}.zip").read_bytes())
    (portable / f".pre-update-{unknown.stem}.json").write_text("not a valid tracking record", encoding="utf-8")
    changed = create(PRE_UPDATE)
    changed_path = portable / f"{changed}.zip"
    changed_path.write_bytes(b"unrecognized replacement")
    external = tmp_path / "external-manuscript.zip"
    external.write_bytes(b"external copy")
    automatic = [create(PRE_UPDATE) for _ in range(4)]

    records = {record["id"]: record for record in client.get(ROUTE).json()}
    assert set(records) == {manual, unknown.stem, changed, *automatic[1:]}
    assert all(records[backup]["origin"] is None for backup in (manual, unknown.stem, changed))
    assert all(records[backup]["origin"] == "pre-update" for backup in automatic[1:])
    assert not list(portable.glob(f"*{automatic[0]}*"))
    assert external.read_bytes() == b"external copy"


def test_rotation_defers_busy_copy_and_keeps_previous_backups_when_creation_fails(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    retained = [client.post(ROUTE, json=PRE_UPDATE).json()["id"] for _ in range(3)]
    portable = services.db.path.parent / "recovery" / "portable"
    oldest = portable / f"{retained[0]}.zip"
    with recovery_portable_router._archive_use(oldest):
        response = client.post(ROUTE, json=PRE_UPDATE)
        assert response.status_code == 201
        fourth = response.json()["id"]
        assert oldest.is_file()

    def failed_record(*args: object) -> None:
        raise PermissionError

    with monkeypatch.context() as blocked:
        blocked.setattr(recovery_portable_router, "record_update_backup", failed_record)
        failed = client.post(ROUTE, json=PRE_UPDATE)
    assert failed.status_code == 409 and failed.json()["error"]["code"] == "backup_tracking_failed"
    after_failure = client.get(ROUTE).json()
    assert {item["id"] for item in after_failure if item["origin"] == "pre-update"} == {*retained, fourth}
    assert len([item for item in after_failure if item["origin"] is None]) == 1

    def failed_archive(*args: object) -> None:
        raise ConflictError("Synthetic backup verification failure.")

    with monkeypatch.context() as blocked:
        blocked.setattr(recovery_portable_router, "create_archive", failed_archive)
        assert client.post(ROUTE, json=PRE_UPDATE).status_code == 409
    assert client.get(ROUTE).json() == after_failure

    response = client.post(ROUTE, json=PRE_UPDATE)
    assert response.status_code == 201
    actual = {item["id"] for item in client.get(ROUTE).json() if item["origin"] == "pre-update"}
    assert actual == {retained[-1], fourth, response.json()["id"]}


def test_rotation_rechecks_the_candidate_after_taking_its_lock(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    response = client.post(ROUTE, json=PRE_UPDATE)
    assert response.status_code == 201
    oldest = response.json()["id"]
    for _ in range(2):
        assert client.post(ROUTE, json=PRE_UPDATE).status_code == 201
    path = services.db.path.parent / "recovery" / "portable" / f"{oldest}.zip"
    enumerate_backups = recovery_portable_router.tracked_update_backups

    def replace_after_enumeration(root: Path) -> list[tuple[Path, recovery_update_backups.UpdateBackupRecord]]:
        tracked = list(enumerate_backups(root))
        path.write_bytes(b"replacement after enumeration")
        return tracked

    with monkeypatch.context() as changed:
        changed.setattr(recovery_portable_router, "tracked_update_backups", replace_after_enumeration)
        assert client.post(ROUTE, json=PRE_UPDATE).status_code == 201
    assert path.read_bytes() == b"replacement after enumeration"


def test_automatic_backup_ignores_unresolvable_tracking_metadata(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    response = client.post(ROUTE, json=PRE_UPDATE)
    assert response.status_code == 201
    archive_id = response.json()["id"]
    previous = services.db.path.parent / "recovery" / "portable" / f"{archive_id}.zip"
    sidecar = previous.with_name(f".pre-update-{archive_id}.json")
    original_resolve = Path.resolve

    def resolve(path: Path, strict: bool = False) -> Path:
        if path == sidecar:
            raise RuntimeError("A redirected metadata path cannot be resolved.")
        return original_resolve(path, strict)

    with monkeypatch.context() as unavailable:
        unavailable.setattr(Path, "resolve", resolve)
        created = client.post(ROUTE, json=PRE_UPDATE)
        assert created.status_code == 201
        assert created.json()["origin"] == "pre-update"
        assert previous.is_file()
        assert client.post(f"{ROUTE}/{archive_id}/verify").json()["origin"] is None


def test_rotation_ignores_oversized_records_and_unrecognized_sidecars(tmp_path: Path) -> None:
    archive = tmp_path / ("a" * 32 + ".zip")
    archive.write_bytes(b"untracked backup")
    oversized = tmp_path / f".pre-update-{archive.stem}.json"
    oversized.write_bytes(b" " * (recovery_update_backups._RECORD_BYTES + 1))
    (tmp_path / ".pre-update-unrecognized.json").write_text("{}", encoding="utf-8")
    assert recovery_update_backups.update_backup_record(archive, archive.stat()) is None
    assert list(recovery_update_backups.tracked_update_backups(tmp_path)) == []
    assert archive.read_bytes() == b"untracked backup"
