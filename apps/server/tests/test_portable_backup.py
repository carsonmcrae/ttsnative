# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Exercise portable backup, corruption detection, and separate restoration.

Scope: Synthetic libraries, private-data exclusions, exact owned file bytes and host access.
Does NOT belong: Exercising a real user library or certifying installed updates.
"""

from __future__ import annotations

import json
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from io import BytesIO
from pathlib import Path
from threading import Event
from zipfile import ZipFile

import anyio
import pytest
from fastapi.testclient import TestClient

from book_builders import MobiSpec, make_mobi
from ltts import recovery_portable_router
from ltts.container import Services
from ltts.db import Database
from ltts.documents.repository import DocumentRepository
from ltts.errors import ConflictError
from ltts.lan.policy import refused_remotely
from ltts.recovery_portable import DATABASE, MANIFEST

ROUTE = "/api/recovery/archives"
PRE_UPDATE = {"scope": "complete", "origin": "pre-update"}


def _library(services: Services) -> dict[str, bytes]:
    media = {
        "voices/session/take.wav": b"voice reference",
        "covers/private.webp": b"saved cover",
        "media/imports/track.wav": b"my sound",
        "included-books/example.epub": b"downloaded included book",
        "exports/final/book.mp3": b"saved audio",
        "exports/pause/parts/one.wav": b"pending audio",
        "secrets/integration.secret": b"not portable",
        "cache/audio/a.wav": b"regenerable",
    }
    root = services.db.path.parent
    for relative, content in media.items():
        item = root / relative
        item.parent.mkdir(parents=True, exist_ok=True)
        item.write_bytes(content)
    with services.db.connect() as db:
        db.execute("INSERT INTO preferences VALUES('custom','1.25')")
        db.execute(
            "INSERT INTO integrations (name, config_json) VALUES('speech-api','{\"token_hash\": \"fixture-do-not-copy\"}')"
        )
    return media


@pytest.mark.parametrize("scope", ["essential", "complete"])
def test_portable_roundtrip_keeps_source_work_and_excludes_credentials(
    client: TestClient, services: Services, scope: str
) -> None:
    media = _library(services)
    original = make_mobi(MobiSpec(exth=[(100, b"Original Author"), (524, b"fr")]))
    imported = client.post(
        "/api/documents/upload",
        params={"filename": "private.mobi"},
        content=original,
        headers={"Content-Type": "application/octet-stream"},
    )
    assert imported.status_code == 201, imported.text
    document_id = imported.json()["id"]
    edit = client.put(f"/api/documents/{document_id}/details", json={"author": "Edited Author"})
    assert edit.status_code == 200, edit.text
    assert client.get(ROUTE).json() == []
    create = client.post(ROUTE, json={"scope": scope})
    assert create.status_code == 201, create.text
    saved = create.json()
    assert client.get(ROUTE).json() == [saved]
    item = f"{ROUTE}/{saved['id']}"
    assert client.post(item + "/verify").json() == saved
    archive = client.get(item + "/download")
    assert archive.status_code == 200
    assert archive.headers["Cache-Control"] == "no-store"
    expected = {
        key: value
        for key, value in media.items()
        if not key.startswith(("secrets/", "cache/")) and (scope == "complete" or not key.startswith("exports/"))
    }
    with ZipFile(BytesIO(archive.content)) as zipped:
        assert set(zipped.namelist()) == {DATABASE, MANIFEST, *expected}
        assert b"fixture-do-not-copy" not in zipped.read(DATABASE)
        for key, value in expected.items():
            assert zipped.read(key) == value
    with services.db.connect() as source:
        source.execute("UPDATE preferences SET value_json='2' WHERE key='custom'")
    restored = client.post(item + "/restore-copy")
    assert restored.status_code == 201, restored.text
    folder = Path(restored.json()["directory"])
    with closing(sqlite3.connect(folder / DATABASE)) as db:
        assert db.execute("SELECT value_json FROM preferences WHERE key='custom'").fetchone() == ("1.25",)
        assert db.execute("SELECT name FROM integrations").fetchall() == []
        assert db.execute("SELECT content FROM document_sources").fetchone() == (original,)
    book = DocumentRepository(Database(folder / DATABASE)).get(document_id, opened=False)
    assert (book.author, book.language) == ("Edited Author", "fr")
    for key, value in expected.items():
        assert (folder / key).read_bytes() == value
    with services.db.connect() as db:
        assert db.execute("SELECT value_json FROM preferences WHERE key='custom'").fetchone()[0] == "2"
        assert db.execute("SELECT COUNT(*) FROM integrations").fetchone()[0] == 1


@pytest.mark.parametrize("failure", ["traversal", "checksum", "future", "unreadable"])
def test_bad_archive_never_publishes_a_partial_restore(client: TestClient, services: Services, failure: str) -> None:
    _library(services)
    saved = client.post(ROUTE, json={"scope": "essential"}).json()
    root = services.db.path.parent / "recovery"
    path = root / "portable" / f"{saved['id']}.zip"
    with ZipFile(path) as original:
        entries = {name: original.read(name) for name in original.namelist()}
    manifest = json.loads(entries.pop(MANIFEST))
    if failure == "unreadable":
        path.write_bytes(b"half-written ZIP")
    else:
        if failure == "traversal":
            manifest["files"][1]["path"] = "../outside"
        elif failure == "future":
            manifest["schemaVersion"] += 50
        else:
            manifest["files"][1]["sha256"] = "f" * 64
        with ZipFile(path, "w") as changed:
            for name, data in entries.items():
                changed.writestr(name, data)
            changed.writestr(MANIFEST, json.dumps(manifest))
    result = client.post(f"{ROUTE}/{saved['id']}/restore-copy")
    assert result.status_code == 409
    assert not list(root.glob("restored-*"))
    assert not (root.parent / "outside").exists()


def test_portable_backup_restores_only_the_opted_in_assistant_conversation(client: TestClient) -> None:
    assistant = "/api/local-assistant"
    saved_chat = {"id": "a" * 32, "turns": [{"role": "user", "content": "A sentence saved with approval."}]}
    assert client.put(assistant + "/settings", json={"rememberChat": True}).status_code == 200
    assert client.put(assistant + "/conversation", json=saved_chat).json() == saved_chat
    created = client.post(ROUTE, json={"scope": "essential"})
    assert created.status_code == 201
    assert client.put(assistant + "/settings", json={"rememberChat": False}).status_code == 200
    restored = client.post(f"{ROUTE}/{created.json()['id']}/restore-copy")
    assert restored.status_code == 201
    with closing(sqlite3.connect(Path(restored.json()["directory"]) / DATABASE)) as db:
        chat = db.execute("SELECT value_json FROM preferences WHERE key='local-assistant-chat'").fetchone()
        assert json.loads(chat[0]) == saved_chat
    assert client.get(assistant + "/conversation").json()["turns"] == []


def test_bad_archive_id_and_remote_peers(client: TestClient, services: Services) -> None:
    assert client.get(ROUTE + "/invalid/download").status_code == 422
    assert client.get(ROUTE + "/" + "a" * 32 + "/download").status_code == 404
    services.settings.allow_network = True
    services.settings.access_token = "synthetic-integration-test-token"
    with TestClient(
        client.app,
        client=("192.168.1.21", 3400),
        headers={"X-LTTS-Client": "web", "Authorization": "Bearer synthetic-integration-test-token"},
    ) as remote:
        assert remote.get(ROUTE).status_code == 403
        assert remote.post(ROUTE, json=PRE_UPDATE).status_code == 403


def test_automatic_backup_is_identified_and_restorable(client: TestClient, services: Services) -> None:
    services.settings.build_version = "2.6.0"
    incomplete = client.post(ROUTE, json={"scope": "essential", "origin": "pre-update"})
    assert incomplete.status_code == 409 and incomplete.json()["error"]["code"] == "backup_incomplete"
    assert client.post(ROUTE, json={"scope": "complete", "origin": "unknown"}).status_code == 422
    media = _library(services)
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
    assert (folder / "exports/final/book.mp3").read_bytes() == media["exports/final/book.mp3"]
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


def test_removes_only_the_selected_local_archive(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    created = client.post(ROUTE, json={"scope": "essential"}).json()
    kept = client.post(ROUTE, json={"scope": "complete"}).json()
    copies = services.db.path.parent / "recovery" / "portable"
    unrelated = copies / "notes.txt"
    unrelated.write_text("Keep this note.", encoding="utf-8")
    nested = copies / "nested"
    nested.mkdir()
    (nested / ("a" * 32 + ".zip")).write_bytes(b"not a managed backup")
    storage = "/api/system/storage/backups/items"
    assert client.get(storage).json()["total"] == 2
    item = ROUTE + "/" + created["id"]
    assert refused_remotely("DELETE", item)

    def locked(_path: Path, *, missing_ok: bool) -> None:
        assert missing_ok
        raise PermissionError

    with monkeypatch.context() as blocked:
        blocked.setattr(Path, "unlink", locked)
        response = client.delete(item)
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "backup_remove_failed"
    assert client.delete(item).status_code == 204
    assert client.delete(item).status_code == 404
    assert client.get(ROUTE).json() == [kept]
    remaining = client.get(storage).json()
    assert remaining["total"] == 1 and remaining["items"][0]["bytes"] == kept["size"]
    assert unrelated.read_text(encoding="utf-8") == "Keep this note."
    assert services.db.path.is_file()


def test_archive_deletion_waits_for_its_range_transfer_only(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    created = client.post(ROUTE, json={"scope": "essential"}).json()
    unrelated = client.post(ROUTE, json={"scope": "essential"}).json()
    item = ROUTE + "/" + created["id"]
    path = services.db.path.parent / "recovery" / "portable" / (created["id"] + ".zip")
    expected = path.read_bytes()[7:16]
    started = Event()
    resume = Event()
    stream_range = recovery_portable_router.ArchiveResponse._handle_single_range

    async def pause_transfer(response, *args):
        started.set()
        assert await anyio.to_thread.run_sync(resume.wait, 5)
        await stream_range(response, *args)

    monkeypatch.setattr(recovery_portable_router.ArchiveResponse, "_handle_single_range", pause_transfer)
    with ThreadPoolExecutor(max_workers=1) as pool:
        pending = pool.submit(client.get, item + "/download", headers={"Range": "bytes=7-15"})
        try:
            assert started.wait(5)
            blocked = client.delete(item)
            assert blocked.status_code == 409 and blocked.json()["error"]["code"] == "backup_in_use"
            assert client.post(item + "/verify").json() == created
            assert client.delete(ROUTE + "/" + unrelated["id"]).status_code == 204
        finally:
            resume.set()
        download = pending.result(timeout=5)
    assert download.status_code == 206 and download.content == expected
    assert download.headers["content-range"] == f"bytes 7-15/{created['size']}"
    with recovery_portable_router._archive_use(path, remove=True):
        busy = client.get(item + "/download")
        assert busy.status_code == 409 and busy.json()["error"]["code"] == "backup_in_use"
    assert client.delete(item).status_code == 204


def test_archive_removed_during_listing_is_skipped(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    assert client.post(ROUTE, json={"scope": "essential"}).status_code == 201
    read = recovery_portable_router.archive_manifest

    def remove_after_read(path: Path):
        manifest = read(path)
        path.unlink()
        return manifest

    monkeypatch.setattr(recovery_portable_router, "archive_manifest", remove_after_read)
    assert client.get(ROUTE).json() == []


@pytest.mark.parametrize(("method", "resource"), [("GET", "/download"), ("POST", "/verify")])
def test_archive_removed_after_lookup_reports_missing(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, method: str, resource: str
) -> None:
    created = client.post(ROUTE, json={"scope": "essential"}).json()
    lookup = recovery_portable_router._item

    def remove_after_lookup(services: Services, archive_id: str) -> Path:
        path = lookup(services, archive_id)
        path.unlink()
        return path

    monkeypatch.setattr(recovery_portable_router, "_item", remove_after_lookup)
    response = client.request(method, ROUTE + "/" + created["id"] + resource)
    assert response.status_code == 404 and response.json()["error"]["code"] == "backup_missing"


def test_offline_commands_respect_a_new_user_selected_destination(
    services: Services, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    from ltts.cli import main

    _library(services)
    monkeypatch.setenv("LTTS_DATA_DIR", str(services.db.path.parent))
    monkeypatch.setenv("LTTS_MIN_FREE_DISK_MB", "0")
    archive = tmp_path / "off-device.zip"
    assert main(["recovery", "create", str(archive), "--scope", "complete"]) == 0
    assert main(["recovery", "create", str(archive)]) == 1  # keep the existing verified copy
    assert main(["recovery", "verify", str(archive)]) == 0
    assert main(["recovery", "restore", str(archive), "--destination", str(tmp_path)]) == 0
    [restored] = tmp_path.glob("restored-*")
    assert (restored / "exports" / "final" / "book.mp3").read_bytes() == b"saved audio"
    assert "Verified separate library" in capsys.readouterr().out


def _annotated_document(client: TestClient, original: bytes) -> tuple[str, dict]:
    uploaded = client.post(
        "/api/documents/upload?filename=the-inlet.md",
        content=original,
        headers={"Content-Type": "text/markdown"},
    )
    assert uploaded.status_code == 201, uploaded.text
    document_id = uploaded.json()["id"]
    address = f"/api/documents/{document_id}"
    sections = client.get(address + "/sections/0").json()
    passage = next(segment for segment in sections["segments"] if "fog" in segment["text"])
    comment = client.post(
        address + "/comments",
        json={
            "sectionIndex": 0,
            "paragraphIndex": passage["paragraphIndex"],
            "quote": "The fog",
            "body": "Check the chronology here.",
            "searchable": True,
        },
    )
    assert comment.status_code == 201, comment.text
    change = client.post(
        address + "/edits",
        json={
            "sectionIndex": 0,
            "paragraphIndex": passage["paragraphIndex"],
            "expectedVersion": 0,
            "text": "At sunrise, The fog lifted from the harbor.",
        },
    )
    assert change.status_code == 200, change.text
    [moved_comment] = client.get(address + "/comments").json()
    assert moved_comment["quoteOffset"] == len("At sunrise, ")
    return document_id, moved_comment


def _revised_manuscript(client: TestClient) -> str:
    draft = client.post("/api/manuscripts", json={"title": "Before the update"}).json()
    manuscript = f"/api/manuscripts/{draft['id']}"
    draft["chapters"][0]["text"] = "First saved chapter."
    saved = client.put(manuscript, json={key: draft[key] for key in ("title", "author", "chapters", "revision")})
    assert saved.status_code == 200, saved.text
    assert saved.json()["revision"] == 2
    edited = saved.json()
    edited["chapters"][0]["text"] = "Second saved chapter version."
    latest = client.put(manuscript, json={key: edited[key] for key in ("title", "author", "chapters", "revision")})
    assert latest.status_code == 200 and latest.json()["revision"] == 3
    return str(draft["id"])


def test_downloaded_complete_backup_recovers_saved_work_when_live_library_is_unreadable(
    client: TestClient, services: Services, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from ltts.cli import main

    media = _library(services)
    original = b"# The inlet\n\nThe fog lifted from the harbor.\n"
    document_id, comment = _annotated_document(client, original)
    draft_id = _revised_manuscript(client)

    record = client.post(ROUTE, json={"scope": "complete"})
    assert record.status_code == 201, record.text
    item = f"{ROUTE}/{record.json()['id']}"
    assert client.post(item + "/verify").status_code == 200
    downloaded = client.get(item + "/download")
    assert downloaded.status_code == 200
    separate_drive = tmp_path / "separate-storage"
    separate_drive.mkdir()
    archive = separate_drive / "Before update.zip"
    archive.write_bytes(downloaded.content)

    # Model a failed update using a different, unreadable active profile. Recovery must not read it.
    failed_profile = tmp_path / "failed-profile"
    failed_profile.mkdir()
    damage = b"Unreadable database after interrupted update."
    (failed_profile / DATABASE).write_bytes(damage)
    monkeypatch.setenv("LTTS_DATA_DIR", str(failed_profile))
    monkeypatch.setenv("LTTS_MIN_FREE_DISK_MB", "0")
    assert main(["recovery", "verify", str(archive)]) == 0
    assert main(["recovery", "restore", str(archive), "--destination", str(separate_drive)]) == 0
    [restored] = separate_drive.glob("restored-*")
    assert (failed_profile / DATABASE).read_bytes() == damage
    assert archive.read_bytes() == downloaded.content
    with closing(sqlite3.connect(restored / DATABASE)) as db:
        assert db.execute("PRAGMA integrity_check").fetchone() == ("ok",)
        assert db.execute("SELECT content FROM document_sources WHERE document_id=?", (document_id,)).fetchone() == (
            original,
        )
        assert db.execute(
            "SELECT id, body, searchable, quote, quote_offset FROM document_comments WHERE document_id=?",
            (document_id,),
        ).fetchone() == (comment["id"], "Check the chronology here.", 1, "The fog", comment["quoteOffset"])
        assert db.execute("SELECT after_text FROM paragraph_edits WHERE document_id=?", (document_id,)).fetchone() == (
            "At sunrise, The fog lifted from the harbor.",
        )
        revision, chapters = db.execute("SELECT revision, chapters FROM manuscripts WHERE id=?", (draft_id,)).fetchone()
        assert revision == 3
        assert json.loads(chapters)[0]["text"] == "Second saved chapter version."
        history = db.execute(
            "SELECT revision FROM manuscript_revisions WHERE manuscript_id=? ORDER BY revision", (draft_id,)
        ).fetchall()
        assert history == [(1,), (2,)]
    assert {name: (restored / name).read_bytes() for name in media if not name.startswith(("secrets/", "cache/"))} == {
        name: content for name, content in media.items() if not name.startswith(("secrets/", "cache/"))
    }


def test_disk_full_and_busy_jobs_leave_no_partial_archives(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    _library(services)
    root = services.db.path.parent / "recovery" / "portable"
    with services.db.connect() as db:
        db.execute("INSERT INTO jobs VALUES('pending','export','running',0,'', '{}',NULL,NULL,'','')")
    refused = client.post(ROUTE, json={"scope": "complete"})
    assert refused.status_code == 409
    assert "Pause exports" in refused.json()["error"]["message"]
    with services.db.connect() as db:
        db.execute("UPDATE jobs SET status='paused' WHERE id='pending'")
    from ltts import recovery_portable
    from ltts.errors import InsufficientStorageError

    def full(_path: Path, _needed: int, _reserve: int) -> None:
        raise InsufficientStorageError("The backup drive is full.")

    monkeypatch.setattr(recovery_portable, "ensure_free_space", full)
    assert client.post(ROUTE, json={"scope": "complete"}).status_code == 507
    assert not list(root.iterdir())
