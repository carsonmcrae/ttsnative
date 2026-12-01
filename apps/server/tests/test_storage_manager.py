# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Check host storage controls with disposable libraries.

Scope: Test cache limits, active readers, cleanup failures, local inventory and safe removal.
Does NOT belong: Physical disk benchmarks or real user files.
"""

from __future__ import annotations

import errno
import multiprocessing
import threading
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from ltts.common import MB
from ltts.container import Services
from ltts.db import Database
from ltts.errors import ConflictError, InsufficientStorageError
from ltts.lan.policy import refused_remotely
from ltts.storage_files import files_under
from ltts.synthesis.cache import AudioCache, consuming_audio
from ltts.synthesis.scheduler import PRIORITY_EXPORT

URL = "/api/system/storage"


def test_lru_shrink_and_settings_survive_restart(services: Services) -> None:
    cache = services.audio_cache
    for key in ("one", "two", "three"):
        cache.put(key, b"123", 1, "test", "test:voice")
    cache.get("one")
    result = cache.configure(6)
    assert result.recovered_bytes == 3
    assert cache.get("two") is None
    assert cache.get("one") and cache.get("three")
    restarted = AudioCache(cache.root, services.db, 100)
    assert restarted.stats() == {"limitBytes": 6, "bytes": 6, "entries": 2}
    assert restarted.configure(None).recovered_bytes == 0
    assert AudioCache(cache.root, services.db, 100).stats()["limitBytes"] == 100


def test_concurrent_clear_preserves_an_oversized_clip_until_the_last_reader(services: Services) -> None:
    cache = services.audio_cache
    cache.configure(1)
    with consuming_audio():
        audio = services.synthesis.render_blocking(
            "kokoro:alpha", "Still speaking.", "sentence", 1, PRIORITY_EXPORT, lambda: False
        )
        with cache.reserve(audio.key):
            report = []
            cleaner = threading.Thread(target=lambda: report.append(cache.cleanup()))
            cleaner.start()
            cleaner.join(5)
            assert report[0].active_entries == 1 and report[0].recovered_bytes == 0
            assert services.synthesis.read(audio)[0].size > 1
        assert audio.path.exists()
    assert not audio.path.exists()


def test_clear_reports_real_bytes_and_preserves_locked_files(
    services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    cache = services.audio_cache
    first = cache.put("first", b"abc", 1, "e", "v")
    second = cache.put("second", b"xyz", 1, "e", "v")
    second.path.write_bytes(b"longer-than-the-index")
    unlink = Path.unlink

    def lock_one(path: Path, missing_ok: bool = False) -> None:
        if path == first.path:
            raise PermissionError
        unlink(path, missing_ok=missing_ok)

    monkeypatch.setattr(Path, "unlink", lock_one)
    result = cache.cleanup()
    assert (result.failed_entries, result.removed_entries, result.recovered_bytes) == (1, 1, 21)
    assert cache.get("first") and cache.get("second") is None


def test_disk_full_during_atomic_publish_keeps_previous_audio(
    services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    cache = services.audio_cache
    audio = cache.put("same", b"original", 1, "e", "v")

    def full(*_: object) -> None:
        raise OSError(errno.ENOSPC, "no room")

    monkeypatch.setattr(Path, "replace", full)
    with pytest.raises(InsufficientStorageError):
        cache.put("same", b"changed", 2, "e", "v")
    assert audio.path.read_bytes() == b"original" and cache.total_bytes() == 8
    assert list(audio.path.parent.glob("*.tmp")) == []


def test_storage_is_host_only_and_validates_the_limit(client: TestClient, services: Services) -> None:
    for verb, path in (
        ("GET", URL),
        ("POST", URL + "/cleanup"),
        ("GET", URL + "/audio/items"),
        ("PUT", URL + "/cache-limit"),
    ):
        assert refused_remotely(verb, path)
    for limit in (1, 65537, 100.5, True):
        assert client.put(URL + "/cache-limit", json={"limitMb": limit}).status_code == 422
    assert client.put(URL + "/cache-limit", json={"limitMb": 64}).is_success
    data = client.get(URL).json()
    assert data["cacheLimitBytes"] == 64 * MB
    assert client.put(URL + "/cache-limit", json={"limitMb": None}).is_success
    assert services.audio_cache.stats()["limitBytes"] == data["recommendedBytes"]


def test_inventory_preserves_sources_and_files_outside_a_selected_export(
    client: TestClient, services: Services
) -> None:
    document = client.post("/api/documents/text", json={"text": "Original."}).json()
    root = services.settings.resolved_data_dir
    folder = root / "exports" / ("a" * 32)
    folder.mkdir(parents=True)
    (folder / "book.wav").write_bytes(b"finished export")
    (folder / "notes.txt").write_bytes(b"not app output")
    with services.db.connect() as conn:
        conn.execute(
            "INSERT INTO jobs VALUES (?, 'export','succeeded',1,'', ?, ?, NULL,'now','now')",
            (folder.name, '{"title":"Test"}', '{"filename":"book.wav"}'),
        )
    overview = client.get(URL).json()
    totals = {row["category"]: row["bytes"] for row in overview["categories"]}
    assert totals["exports"] == 15 and totals["originals"] == 9
    assert client.get(URL + "/originals/items").json()["items"][0]["id"] == document["id"]
    item = client.get(URL + "/exports/items").json()["items"][0]
    assert item["removable"]
    assert (
        client.post(URL + "/cleanup", json={"category": "exports", "itemId": item["id"]}).json()["recoveredBytes"] == 15
    )
    assert (folder / "notes.txt").read_bytes() == b"not app output"
    assert client.get("/api/documents/" + document["id"]).is_success


def test_stopped_exports_retain_resumable_parts_and_active_scratch(client: TestClient, services: Services) -> None:
    root = services.settings.resolved_data_dir
    folder = root / "exports" / ("a" * 32)
    parts = folder / "parts"
    parts.mkdir(parents=True)
    scratch = parts / ("." + "a" * 32 + ".tmp")
    scratch.write_bytes(b"temp")
    part = parts / ("000001-" + "c" * 16 + ".flac")
    part.write_bytes(b"saved")
    with services.db.connect() as conn:
        conn.execute(
            "INSERT INTO jobs VALUES (?, 'export','paused',0,'', '{}', NULL, NULL,'now','now')", (folder.name,)
        )
    items = client.get(URL + "/temporary/items", params={"sort": "size"}).json()["items"]
    assert [row["bytes"] for row in items] == [5, 4]
    request = {"category": "temporary", "itemId": items[1]["id"]}
    with services.db.connect() as conn:
        conn.execute("UPDATE jobs SET status='running' WHERE id=?", (folder.name,))
    assert client.post(URL + "/cleanup", json=request).json()["activeEntries"] == 1
    with services.db.connect() as conn:
        conn.execute("UPDATE jobs SET status='paused' WHERE id=?", (folder.name,))
    services.storage.invalidate()
    assert client.post(URL + "/cleanup", json=request).json()["recoveredBytes"] == 4
    assert part.exists()


def test_walk_skips_a_reparse_point(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import ltts.storage_files as scan

    root = tmp_path / "app"
    outside = root / "redirect"
    outside.mkdir(parents=True)
    (outside / "private").write_bytes(b"elsewhere")
    kept = root / "owned"
    kept.write_bytes(b"ok")
    inode = outside.stat().st_ino
    monkeypatch.setattr(scan, "linked", lambda info: info.st_ino == inode)
    assert [path for path, _ in files_under(root, set(), [])] == [kept]


def test_independent_service_instances_observe_live_and_stale_leases(services: Services) -> None:
    speaker = services.audio_cache
    manager = AudioCache(speaker.root, services.db, speaker.recommended_bytes)
    with speaker.reserve("clip"):
        file = speaker.put("clip", b"speaking", 1, "e", "voice")
        with manager.reserve("clip"):
            shared = manager.put("clip", b"other", 2, "e", "voice")
            assert shared.duration_s == 1 and shared.path.read_bytes() == b"speaking"
        assert manager.configure(1).active_entries == 1
        assert manager.purge_voice("voice") == 0 and file.path.exists()
    assert not file.path.exists()
    manager.configure(None)
    speaker.put("later", b"ok", 1, "e", "voice")
    with services.db.connect() as conn:
        conn.execute("INSERT INTO preferences VALUES ('audio-cache-lease/invalid/later','true')")
    assert manager.cleanup().recovered_bytes == 2


def test_preview_holds_its_file_through_range_response(client: TestClient, services: Services) -> None:
    services.audio_cache.configure(1)
    doc = client.post("/api/documents/text", json={"text": "A sentence."}).json()
    preview = client.get(
        f"/api/documents/{doc['id']}/segments/0/audio", params={"voice": "kokoro:alpha"}, headers={"Range": "bytes=0-3"}
    )
    assert preview.status_code == 206 and preview.content == b"RIFF"
    assert services.audio_cache.total_bytes() == 0


def test_restart_recounts_changed_sizes_and_retains_uninspectable_records(services: Services) -> None:
    cache = services.audio_cache
    changed = cache.put("changed", b"old", 1, "e", "v")
    missing = cache.put("gone", b"xx", 1, "e", "v")
    uninspectable = cache.put("legacy", b"x", 1, "e", "v")
    changed.path.write_bytes(b"correct length")
    missing.path.unlink()
    with services.db.connect() as conn:
        conn.execute("UPDATE audio_cache SET key='invalid-key' WHERE key='legacy'")
    restarted = AudioCache(cache.root, services.db, 100)
    assert restarted.stats() == {"entries": 2, "bytes": 15, "limitBytes": 100}
    assert restarted.get("gone") is None
    changed.path.unlink()
    assert restarted.clear() == 0  # missing entries cost zero bytes, invalid legacy paths are left alone
    assert uninspectable.path.read_bytes() == b"x"
    assert restarted.cleanup().failed_entries == 1


def test_read_locks_survive_process_inspection_denial(services: Services, monkeypatch: pytest.MonkeyPatch) -> None:
    import psutil

    cache = services.audio_cache
    for key in ("a", "b"):
        cache.put(key, b"read", 1, "e", "v")

    def denied(_: object) -> float:
        raise psutil.AccessDenied()

    with cache.reserve("a"), cache.reserve("b"), monkeypatch.context() as patched:
        patched.setattr(psutil.Process, "create_time", denied)
        result = cache.cleanup()
        assert result.active_entries == 2 and result.removed_entries == 0
    assert cache.configure(1).removed_entries == 2


def test_linked_cache_folders_and_failed_publish_leave_no_partial_files(
    services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    import ltts.synthesis.cache as cache_module

    cache = services.audio_cache
    with monkeypatch.context() as patched:
        patched.setattr(cache_module, "linked", lambda _: True)
        with pytest.raises(ConflictError, match="cache location"):
            cache.put("linked", b"data", 1, "e", "v")

    def deny(*_: object) -> None:
        raise PermissionError("locked")

    monkeypatch.setattr(Path, "replace", deny)
    with pytest.raises(PermissionError):
        cache.put("locked", b"data", 1, "e", "v")
    assert cache.total_bytes() == 0 and not list(cache.root.rglob("*.tmp"))


def _clean_in_another_process(root: Path, db: Path) -> None:
    cache = AudioCache(root, Database(db), 100)
    result = cache.cleanup()
    assert (result.active_entries, result.recovered_bytes) == (1, 0)


def test_another_python_process_cannot_evict_playing_audio(services: Services) -> None:
    cache = services.audio_cache
    key = "playing"
    with cache.reserve(key):
        audio = cache.put(key, b"active", 1, "e", "v")
        worker = multiprocessing.get_context("spawn").Process(
            target=_clean_in_another_process, args=(cache.root, services.db.path)
        )
        worker.start()
        try:
            worker.join(20)
            assert worker.exitcode == 0 and audio.path.read_bytes() == b"active"
        finally:
            if worker.is_alive():
                worker.terminate()
                worker.join(5)
            worker.close()
    assert cache.cleanup().recovered_bytes == 6
