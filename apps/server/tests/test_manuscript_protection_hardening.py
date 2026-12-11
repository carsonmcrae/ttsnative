# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify recoverable destructive edits, time limits and valid retention.

Scope: A disposable library and external archive directory with simulated shutdown and corruption.
Does NOT belong: Packaged installer lifecycle testing or modification of user-authored files.
"""

from __future__ import annotations

import json
import zipfile
from pathlib import Path
from threading import Event
from time import monotonic
from typing import Any

import pytest
from fastapi.testclient import TestClient

from ltts import manuscript_backup
from ltts import manuscript_backup_archive as archive
from ltts import manuscript_backup_index as index
from ltts.container import Services
from ltts.db import BEGIN_IMMEDIATE
from ltts.manuscript_history import HISTORY_COUNT
from ltts.manuscript_models import Manuscript
from ltts.manuscript_recovery_queue import destructive_edit, queue_recovery, queued_revisions
from test_manuscript_protection import MANUSCRIPTS, PROTECTION, backup_status, save, start
from test_manuscript_protection_boundaries import _contents, _replace, sample


def snapshots(client: TestClient) -> list[dict[str, Any]]:
    result = client.get(f"{PROTECTION}/snapshots")
    assert result.status_code == 200
    return list(result.json())


def test_protects_destructive_revisions_across_ordinary_saves_and_restart(
    client: TestClient, services: Services
) -> None:
    added = start(client, "A book with erasable chapters")
    chapters = [
        {**added["chapters"][0], "text": "Älter and quieter. " * 20},
        {"id": "b" * 32, "title": "The second chapter", "text": "Keep the scene before removing it."},
        {"id": "c" * 32, "title": "The third chapter", "text": "Keeping the last paragraph too."},
    ]
    original = save(client, added, chapters)
    one_removed = save(client, original, chapters[:2])
    two_removed = save(client, one_removed, chapters[:1])
    route = f"{MANUSCRIPTS}/{original['id']}"
    edited = client.put(
        route,
        params={"protect_previous": "true"},
        json={
            "revision": two_removed["revision"],
            "title": original["title"],
            "author": original["author"],
            "chapters": [{**chapters[0], "text": chapters[0]["text"].replace("quieter", "faster")}],
        },
    ).json()
    # A stale bulk operation cannot add a recovery point or overwrite the newer draft.
    stale = client.put(
        route,
        params={"protect_previous": "true"},
        json={key: original[key] for key in ("title", "author", "revision", "chapters")},
    )
    assert stale.status_code == 409
    changed = save(client, edited, [{**chapters[0], "text": "An unrelated replacement. " * 14}])
    restore = client.post(
        f"{route}/revisions/{two_removed['revision']}/restore", json={"expectedRevision": changed["revision"]}
    )
    assert restore.status_code == 200
    latest = restore.json()
    for _ in range(HISTORY_COUNT + 2):
        chapter = latest["chapters"][0]
        latest = save(client, latest, [{**chapter, "text": chapter["text"] + " More words."}])
    protected = [original, one_removed, two_removed, edited, changed]
    with services.db.connect() as conn:
        assert queued_revisions(conn, latest["id"]) == [draft["revision"] for draft in protected]
    assert backup_status(client)["manuscripts"][0]["state"] == "pending"

    restarted = manuscript_backup.ManuscriptProtection(services.settings, services.db)
    restarted.sync()
    with services.db.connect() as conn:
        assert queued_revisions(conn, latest["id"]) == []
    listed = {item["revision"]: item for item in snapshots(client)}
    for expected in [*protected, latest]:
        record = listed[expected["revision"]]
        assert record["bytes"] > 0
        assert client.get(f"{PROTECTION}/snapshots/{record['id']}/preview").json() == expected

    # Prove the archived Markdown remains useful after loss of this disposable primary library.
    first_file = index.manuscript_folder(Path(backup_status(client)["directory"]), original["id"])
    first_file /= listed[original["revision"]]["id"].split("-")[1] + archive.EXTENSION
    with services.db.connect() as conn:
        conn.execute("DELETE FROM manuscripts WHERE id=?", (original["id"],))
    recovered = client.post(f"{PROTECTION}/restore-upload", content=first_file.read_bytes())
    assert recovered.status_code == 201
    assert recovered.json() == original


def test_caps_queued_revisions_and_skips_disabled_protection(client: TestClient, services: Services) -> None:
    book = start(client)
    with services.db.connect() as conn:
        conn.execute(BEGIN_IMMEDIATE)
        draft = sample().model_copy(update={"id": book["id"]})
        for revision in range(1, 21):
            queue_recovery(conn, draft.model_copy(update={"revision": revision}))
        assert queued_revisions(conn, draft.id) == [1, 14, 15, 16, 17, 18, 19, 20]
    assert client.put(PROTECTION, json={"enabled": False}).status_code == 200
    with services.db.connect() as conn:
        queue_recovery(conn, draft.model_copy(update={"revision": 21}))
        assert queued_revisions(conn, draft.id) == [1, 14, 15, 16, 17, 18, 19, 20]


def test_previous_text_replacement_is_bounded_and_conservative() -> None:
    original = sample()
    chapter = original.chapters[0].model_copy(update={"text": "Opening line. " * 30})
    original = original.model_copy(update={"chapters": [chapter]})
    for text, preserves in [
        (chapter.text, False),
        (chapter.text + "Ending", False),
        ("Different opening. " + chapter.text, False),
        (chapter.text[:90], True),
        ("Different prose. " * 40, True),
    ]:
        replacement = original.model_copy(update={"chapters": [chapter.model_copy(update={"text": text})]})
        assert destructive_edit(original, replacement) is preserves


def test_retention_counts_only_verifiable_archives(client: TestClient, services: Services) -> None:
    initial = start(client)
    current = initial
    protection = services.manuscript_protection
    records: list[Path] = []
    for revision in range(8):
        current = save(client, current, [{**current["chapters"][0], "text": f"Available text {revision}."}])
        protection.sync()
        folder = index.manuscript_folder(Path(backup_status(client)["directory"]), initial["id"])
        record = next(row for row in snapshots(client) if row["revision"] == current["revision"])
        records.append(folder / (record["id"].split("-")[1] + archive.EXTENSION))
    damaged = records[-1]
    contents = _contents(damaged)
    contents["Chapters/001.md"] = b"# Chapter 1\n\nBad content but a readable ZIP."
    _replace(damaged, contents)
    unknown = records[-2]
    contents = _contents(unknown)
    manifest = json.loads(contents["manifest.json"])
    manifest["format"] = "ttsnative.manuscript/99"
    contents["manifest.json"] = json.dumps(manifest).encode()
    _replace(unknown, contents)
    staging = folder / ".writing-interrupted.tmp"
    with zipfile.ZipFile(staging, "w") as incomplete:
        incomplete.writestr("manifest.json", b"{}")
    current = save(client, current, [{**current["chapters"][0], "text": "A new valid archive."}])
    protection.sync()
    listed = snapshots(client)
    unreadable = [entry for entry in listed if not entry["compatible"]]
    assert len(unreadable) == 2 and all(item["bytes"] > 0 for item in unreadable)
    assert records[0].exists()
    assert damaged.exists() and unknown.exists() and staging.exists()
    assert backup_status(client)["manuscripts"][0]["backupRevision"] == current["revision"]


def test_rollback_keeps_current_manual_and_already_published_recovery_points(
    client: TestClient, services: Services
) -> None:
    added = start(client)
    chapters = [{**added["chapters"][0], "text": "An older scene. " * 12}]
    before = save(client, added, chapters)
    protection = services.manuscript_protection
    protection.sync()
    folder = index.manuscript_folder(Path(backup_status(client)["directory"]), added["id"])
    earlier = next(entry for entry in snapshots(client) if entry["revision"] == before["revision"])
    earlier_path = folder / (earlier["id"].split("-")[1] + archive.EXTENSION)
    manual = archive.write_snapshot(folder, Manuscript.model_validate(added), manual=True, reserve_mb=0)

    # An installation can exit after publishing a ZIP and before retiring a recovery intent.
    current = save(client, before, [{**chapters[0], "text": "A total replacement."}])
    item = Manuscript.model_validate(current)
    last = archive.write_snapshot(folder, item, manual=False, reserve_mb=0)
    for revision in range(4, 16):
        archive.write_snapshot(folder, item.model_copy(update={"revision": revision}), manual=False, reserve_mb=0)
    with services.db.connect() as conn:
        conn.execute("DELETE FROM manuscript_revisions WHERE manuscript_id=? AND revision=1", (item.id,))
        # An older application can prune ordinary history without honoring the current queue.
        queue_recovery(conn, Manuscript.model_validate(added))
    protection.sync()

    with services.db.connect() as conn:
        assert queued_revisions(conn, item.id) == []
    assert earlier_path.is_file()
    assert (folder / (last.id + archive.EXTENSION)).is_file()
    assert (folder / (manual.id + archive.EXTENSION)).is_file()
    assert sum(entry["revision"] == item.revision for entry in snapshots(client)) == 1
    assert backup_status(client)["manuscripts"][0]["state"] == "current"


def test_equal_titles_use_stable_folders_across_renames(client: TestClient, services: Services) -> None:
    first, second = start(client, "Twins"), start(client, "Twins")
    protection = services.manuscript_protection
    protection.sync()
    old = {item["manuscriptId"]: item["id"] for item in snapshots(client)}
    assert set(old) == {first["id"], second["id"]}
    renamed = save(client, {**first, "title": "A different title"}, first["chapters"])
    protection.sync()
    listed = {item["id"]: item for item in snapshots(client)}
    assert listed[old[first["id"]]]["title"] == listed[old[second["id"]]]["title"] == "Twins"
    assert any(item["manuscriptId"] == first["id"] and item["title"] == renamed["title"] for item in listed.values())


def test_save_then_close_flushes_without_waiting_for_coalescing(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    protection = services.manuscript_protection
    protection.settings = services.settings.model_copy(
        update={"env": "production", "manuscript_backup_dir": tmp_path / "shutdown-backups"}
    )
    initial_sync = Event()
    normal_sync = protection.sync

    def sync() -> None:
        normal_sync()
        initial_sync.set()

    monkeypatch.setattr(protection, "sync", sync)
    monkeypatch.setattr(manuscript_backup, "_COALESCE_SECONDS", 60)
    protection.start()
    try:
        assert initial_sync.wait(4)
        draft = start(client)
        latest = save(client, draft, [{**draft["chapters"][0], "text": "Saved just before close."}])
    finally:
        protection.close()
    assert protection._worker is not None and not protection._worker.is_alive()
    assert backup_status(client)["manuscripts"][0]["backupRevision"] == latest["revision"]


def test_unavailable_drive_cannot_block_shutdown_and_next_start_reconciles(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    path = tmp_path / "slow-external"
    protection = services.manuscript_protection
    normal_settings = protection.settings
    protection.settings = normal_settings.model_copy(update={"env": "production", "manuscript_backup_dir": path})
    draft = start(client)
    started, release = Event(), Event()
    write = manuscript_backup.write_snapshot

    def blocked(*args: Any, **kwargs: Any) -> archive.SnapshotManifest:
        started.set()
        assert release.wait(4)
        raise PermissionError("simulated removed drive")

    monkeypatch.setattr(manuscript_backup, "write_snapshot", blocked)
    monkeypatch.setattr(manuscript_backup, "_SHUTDOWN_SECONDS", 0.05)
    protection.start()
    try:
        assert started.wait(4)
        latest = save(client, draft, [{**draft["chapters"][0], "text": "Una copia nueva."}])
        before = monotonic()
        protection.close()
        assert monotonic() - before < 1
        assert protection._worker is not None and protection._worker.is_alive()
    finally:
        release.set()
        if protection._worker is not None:
            protection._worker.join(4)
        protection.settings = normal_settings
    assert protection._worker is not None and not protection._worker.is_alive()
    monkeypatch.setattr(manuscript_backup, "write_snapshot", write)
    resumed = manuscript_backup.ManuscriptProtection(
        protection.settings.model_copy(update={"manuscript_backup_dir": path}), services.db
    )
    assert resumed.status().manuscripts[0].state == "pending"
    resumed.sync()
    assert resumed.status().manuscripts[0].backup_revision == latest["revision"]
