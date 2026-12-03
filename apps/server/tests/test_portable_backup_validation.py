# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Check portable-backup rejection and recovery at filesystem boundaries.

Scope: Actual temporary libraries and ZIPs, changed contents, incomplete copies, and disk publication.
Does NOT belong: Certifying installed builds or using existing personal library data.
"""

from __future__ import annotations

import errno
import hashlib
import json
import os
import shutil
import sqlite3
import stat
from contextlib import closing
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from typing import cast
from unittest.mock import patch
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

import pytest
from fastapi.testclient import TestClient

from ltts import common
from ltts import recovery_portable as backup
from ltts import recovery_portable_router as router
from ltts.container import Services
from ltts.errors import ConflictError

ROUTE = "/api/recovery/archives"


def _archive(services: Services, tmp_path: Path) -> Path:
    target = tmp_path / "copy.zip"
    cover = services.db.path.parent / "covers" / "two.webp"
    cover.parent.mkdir(exist_ok=True)
    cover.write_bytes(b"fixture cover")
    backup.create_archive(services.db.path.parent, target, "complete", 0)
    return target


def _read_entries(path: Path) -> tuple[dict[str, bytes], dict]:
    with ZipFile(path) as zipped:
        items = {name: zipped.read(name) for name in zipped.namelist()}
    return items, json.loads(items.pop(backup.MANIFEST))


def _replace_database(path: Path, members: dict[str, bytes], manifest: dict, replacement: bytes) -> None:
    members[backup.DATABASE] = replacement
    manifest["files"][0].update(bytes=len(replacement), sha256=hashlib.sha256(replacement).hexdigest())
    with ZipFile(path, "w") as changed:
        for name, data in members.items():
            changed.writestr(name, data)
        changed.writestr(backup.MANIFEST, json.dumps(manifest))


@pytest.mark.parametrize(
    "failure",
    [
        "duplicate",
        "manifest",
        "only-manifest",
        "no-database",
        "unexpected-root",
        "compressed",
        "over-bound",
        "link",
        "directory",
    ],
)
def test_validate_zip_metadata_before_restoring_files(
    services: Services, tmp_path: Path, failure: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = _archive(services, tmp_path)
    members, manifest = _read_entries(path)
    with ZipFile(path, "w") as zipped:
        if failure == "duplicate":
            manifest["files"].append({**manifest["files"][1], "path": "covers/TWO.webp"})
        if failure == "no-database":
            members["covers/other.webp"] = members.pop(backup.DATABASE)
            manifest["files"][0]["path"] = "covers/other.webp"
        if failure == "unexpected-root":
            manifest["files"][1]["path"] = "secrets/cover.webp"
        if failure != "only-manifest":
            for name, data in members.items():
                info = ZipInfo(name)
                if name.startswith("covers/") and failure == "link":
                    info.external_attr = stat.S_IFLNK << 16
                if name.startswith("covers/") and failure == "directory":
                    info.filename += "/"
                zipped.writestr(info, data, compress_type=ZIP_DEFLATED if failure == "compressed" else None)
        if failure != "manifest":
            zipped.writestr(backup.MANIFEST, json.dumps(manifest))
    if failure == "over-bound":
        monkeypatch.setattr(backup, "MAX_MANIFEST", 2)
    with pytest.raises(ConflictError, match="damaged or has unsupported"):
        backup.restore_archive(path, tmp_path, 0)
    assert not list(tmp_path.glob("restored-*"))


def test_snapshot_refuses_unsupported_schema_and_enforces_file_count(
    services: Services, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = services.db.path.parent
    _archive(services, tmp_path)
    with monkeypatch.context() as limited:
        limited.setattr(backup, "MAX_ENTRIES", 1)
        with pytest.raises(ConflictError, match="too many files"):
            backup.create_archive(root, tmp_path / "limit.zip", "essential", 0)
    with services.db.connect() as conn:
        conn.execute("PRAGMA user_version=0")
    with pytest.raises(ConflictError, match="schema cannot be exported"):
        backup.create_archive(root, tmp_path / "schema.zip", "essential", 0)
    assert not (tmp_path / "limit.zip").exists()
    assert not (tmp_path / "schema.zip").exists()


def test_an_older_database_without_pairing_or_integrations_can_round_trip(services: Services, tmp_path: Path) -> None:
    with services.db.connect() as conn:
        conn.execute("DROP TABLE lan_devices")
        conn.execute("DROP TABLE integrations")
        conn.execute("PRAGMA user_version=5")
    path = _archive(services, tmp_path)
    assert backup.verify_archive(path).schema_version == 5
    assert (backup.restore_archive(path, tmp_path, 0) / backup.DATABASE).is_file()


def test_consistent_snapshot_pass_does_not_publish_changed_files(
    services: Services, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = _archive(services, tmp_path)
    root = services.db.path.parent
    original = backup._archive_file

    def racing(zipped: ZipFile, source: Path, name: str) -> backup.BackupFile:
        copied = original(zipped, source, name)
        if name.startswith("covers/"):
            source.write_bytes(b"the cover changed")
        return copied

    monkeypatch.setattr(backup, "_archive_file", racing)
    with pytest.raises(ConflictError, match="file changed during backup"):
        backup.create_archive(root, tmp_path / "racing.zip", "essential", 0)
    assert path.is_file()
    assert not (tmp_path / "racing.zip").exists()


def test_backup_retries_when_imported_audio_disappears(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    media = services.db.path.parent / "media" / "imports" / "fixture.wav"
    media.parent.mkdir(parents=True)
    media.write_bytes(b"an imported audio fixture")
    original = backup._archive_file

    def racing(zipped: ZipFile, source: Path, name: str) -> backup.BackupFile:
        if source == media:
            source.unlink()
        return original(zipped, source, name)

    monkeypatch.setattr(backup, "_archive_file", racing)
    response = client.post(ROUTE, json={"scope": "essential"})
    assert response.status_code == 409 and "file changed during backup" in response.json()["error"]["message"]
    assert not list((services.db.path.parent / "recovery" / "portable").iterdir())
    assert client.post(ROUTE, json={"scope": "essential"}).status_code == 201


def test_database_write_during_copy_prevents_publication(
    services: Services, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _archive(services, tmp_path)
    original = backup._archive_file

    def racing(zipped: ZipFile, source: Path, name: str) -> backup.BackupFile:
        copied = original(zipped, source, name)
        if name == backup.DATABASE:
            with services.db.connect() as writer:
                writer.execute("INSERT INTO preferences VALUES('changed-during-backup','1')")
        return copied

    monkeypatch.setattr(backup, "_archive_file", racing)
    with pytest.raises(ConflictError, match="library changed during backup"):
        backup.create_archive(services.db.path.parent, tmp_path / "changing.zip", "essential", 0)
    assert not (tmp_path / "changing.zip").exists()


def test_a_checked_database_with_integration_secrets_is_not_transportable(services: Services, tmp_path: Path) -> None:
    path = _archive(services, tmp_path)
    members, manifest = _read_entries(path)
    db = tmp_path / "sensitive.sqlite3"
    db.write_bytes(members[backup.DATABASE])
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO integrations (name, config_json) VALUES('other','{}')")
    _replace_database(path, members, manifest, db.read_bytes())
    with pytest.raises(ConflictError, match="contains device credentials or integration"):
        backup.verify_archive(path)


def test_backup_listing_reports_a_corrupt_copy_and_does_not_block_valid_copies(
    services: Services, client: TestClient, tmp_path: Path
) -> None:
    archive = _archive(services, tmp_path)
    directory = services.db.path.parent / "recovery" / "portable"
    directory.mkdir(parents=True)
    (directory / "foreign.zip").write_bytes(b"not owned")
    (directory / ("e" * 32 + ".zip")).mkdir()
    (directory / ("c" * 32 + ".zip")).write_bytes(b"incomplete")
    accepted = "b" * 32
    shutil.copyfile(archive, directory / (accepted + ".zip"))
    assert [(item["id"], item["compatible"]) for item in client.get(ROUTE).json()] == [
        (accepted, True),
        ("c" * 32, False),
    ]
    try:
        assert router._ARCHIVING.acquire(blocking=False)
        response = client.post(ROUTE, json={"scope": "essential"})
        assert response.status_code == 409 and response.json()["error"]["code"] == "backup_busy"
    finally:
        router._ARCHIVING.release()


@pytest.mark.parametrize("within_stage", [True, False])
def test_archive_restore_checks_canonical_target_before_opening_output(
    services: Services, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, within_stage: bool
) -> None:
    archived = _archive(services, tmp_path)
    stage = tmp_path / "stage"
    stage.mkdir()
    member = stage / "covers" / "two.webp"
    alternate = (stage if within_stage else tmp_path) / "other.webp"
    original = Path.resolve

    def redirected(path: Path) -> Path:
        return alternate if path == member else original(path)

    monkeypatch.setattr(Path, "resolve", redirected)
    with pytest.raises(ConflictError, match="staging directory"):
        backup.verify_archive(archived, stage)
    assert not alternate.exists() and not member.exists()


def test_member_stream_and_publication_are_bounded(tmp_path: Path) -> None:
    checksum = hashlib.sha256(b"limited").hexdigest()
    item = backup.BackupFile(path="covers/one.webp", bytes=2, sha256=checksum)
    with (
        ZipFile(BytesIO(), "w") as zipped,
        patch.object(zipped, "open", return_value=BytesIO(b"limited")),
        pytest.raises(ConflictError),
    ):
        backup._read_file(zipped, item, tmp_path / "copy.webp")
    assert (tmp_path / "copy.webp").stat().st_size == 0


def test_walker_rejects_windows_links_and_non_regular_files(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    path = tmp_path / "unsafe"
    path.touch()

    def stat_as(attributes: int, kind: int) -> os.stat_result:
        return cast(os.stat_result, SimpleNamespace(st_mode=kind, st_file_attributes=attributes))

    monkeypatch.setattr(Path, "lstat", lambda _: stat_as(1024, stat.S_IFREG))
    with pytest.raises(ConflictError, match="linked library item"):
        backup._regular(path)
    monkeypatch.setattr(Path, "lstat", lambda _: stat_as(0, stat.S_IFIFO))
    with pytest.raises(ConflictError, match="unsupported library item"):
        backup._regular(path)


@pytest.mark.parametrize("windows", [False, True])
def test_publication_writes_a_verified_archive(
    services: Services, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, windows: bool
) -> None:
    monkeypatch.setattr(backup, "_WINDOWS", windows)
    path = _archive(services, tmp_path)
    assert backup.verify_archive(path).scope == "complete"
    assert not list(tmp_path.glob(".backup-*"))


def test_bad_sqlite_bytes_keep_restore_unavailable(services: Services, tmp_path: Path) -> None:
    path = _archive(services, tmp_path)
    members, manifest = _read_entries(path)
    _replace_database(path, members, manifest, b"plaintext is not a library")
    with pytest.raises(ConflictError):
        backup.verify_archive(path)
    assert path.exists()


def test_upload_restores_a_downloaded_zip_into_a_new_library(
    services: Services, client: TestClient, tmp_path: Path
) -> None:
    portable = _archive(services, tmp_path)
    raw = portable.read_bytes()
    response = client.post(ROUTE + "/restore-upload", content=raw, headers={"Content-Type": "application/zip"})
    assert response.status_code == 201, response.text
    recovered = Path(response.json()["directory"])
    assert (recovered / "covers/two.webp").read_bytes() == b"fixture cover"
    with closing(sqlite3.connect(recovered / backup.DATABASE)) as reader:
        assert reader.execute("PRAGMA integrity_check").fetchone() == ("ok",)
    assert services.db.path.is_file()
    assert portable.read_bytes() == raw
    assert not list(recovered.parent.glob(".uploading-portable-*"))
    assert client.get(ROUTE).json() == []


@pytest.mark.parametrize(
    ("length", "payload", "code"),
    [
        ("", b"zip", "invalid_portable_backup"),
        ("1099511627777", b"", "backup_upload_partial"),
        ("4096", b"partial", "backup_upload_partial"),
        ("4", b"junk", "invalid_portable_backup"),
    ],
)
def test_upload_bounds_and_rejects_an_incomplete_or_invalid_backup(
    services: Services, client: TestClient, monkeypatch: pytest.MonkeyPatch, length: str, payload: bytes, code: str
) -> None:
    # A large size hint with enough space reaches stream validation, even beyond the former 1 TiB ceiling.
    monkeypatch.setattr(common.shutil, "disk_usage", lambda _: SimpleNamespace(free=2**41))
    response = client.post(ROUTE + "/restore-upload", content=payload, headers={"Content-Length": length})
    assert response.status_code == 409, response.text
    assert response.json()["error"]["code"] == code
    recovery = services.db.path.parent / "recovery"
    assert not list(recovery.glob("restored-*"))
    assert not list(recovery.glob(".uploading-portable-*"))


def test_upload_waits_until_an_active_backup_finishes(client: TestClient) -> None:
    with router._ARCHIVING:
        response = client.post(ROUTE + "/restore-upload", content=b"zip")
    assert response.status_code == 409 and response.json()["error"]["code"] == "backup_busy"


def test_upload_explains_when_disk_fills_while_restoring(
    services: Services, client: TestClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    raw = _archive(services, tmp_path).read_bytes()

    def disk_full(*_args: object) -> None:
        raise OSError(errno.ENOSPC, "disk exhausted")

    monkeypatch.setattr(backup, "_read_file", disk_full)
    response = client.post(ROUTE + "/restore-upload", content=raw)
    assert response.status_code == 507
    assert "disk filled" in response.json()["error"]["message"]
    recovery = services.db.path.parent / "recovery"
    assert not list(recovery.glob("*portable-*"))
