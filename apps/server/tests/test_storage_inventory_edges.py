# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Exercise storage inventory boundaries with disposable local files.

Scope: Grouped inventory, changing files, locked removals, skipped directories and host checks.
Does NOT belong: Audio rendering, physical disk tests or browsing real libraries.
"""

import os
import stat
from pathlib import Path

import pytest
from fastapi import Request
from fastapi.testclient import TestClient

from ltts.container import Services
from ltts.errors import ForbiddenError
from ltts.modelstore.store import load_manifest
from ltts.storage_files import files_under, regular
from ltts.storage_inventory import Snapshot
from ltts.storage_router import require_host

URL = "/api/system/storage"


def test_inventory_groups_objects_by_owner_and_reports_edits(
    services: Services, client: TestClient, tmp_path: Path
) -> None:
    root = services.settings.resolved_data_dir
    models = services.settings.resolved_models_dir
    bundled = tmp_path / "bundled"
    services.settings.bundled_models_dir = bundled
    pack = next(iter(load_manifest()[0]))
    for filename, blob in [
        (models / pack / "weights", b"weights"),
        (models / pack / "config", b"config"),
        (bundled / pack / "weights", b"bundled"),
        (services.settings.resolved_engines_dir / "chatterbox" / "runtime", b"exe"),
        (root / "voices" / "profile" / "adapter", b"voice"),
        (root / "voices" / "sessions" / "test" / "take.wav", b"take"),
        (root / "included-books" / "example.epub", b"epub"),
        (root / "media" / "imports" / "test.wav", b"managed"),
        (root / "misc" / "older", b"old"),
        (root / "misc" / "newer", b"new"),
        (root / "unclassified", b"other"),
    ]:
        filename.parent.mkdir(parents=True, exist_ok=True)
        filename.write_bytes(blob)
    # Equal modification times in a group retain its existing last-touched value.
    for filename in (root / "misc").iterdir():
        os.utime(filename, (1_700_000_000, 1_700_000_000))
    doc = client.post("/api/documents/text", json={"text": "before then after."}).json()["id"]
    with services.db.connect() as conn:
        conn.execute(
            "INSERT INTO paragraph_edits "
            "(document_id,version,section_idx,paragraph_idx,kind,before_text,after_text,created_at) "
            "VALUES (?,1,0,0,'paragraph','before','after','2026-01-01')",
            (doc,),
        )
    services.audio_cache.put("42" * 32, b"generated", 1, "engine", "voice")
    totals = {row["category"]: row["bytes"] for row in client.get(URL).json()["categories"]}
    assert {
        key: totals[key] for key in ("audio", "edits", "engines", "recordings", "voices", "books", "media", "models")
    } == {
        "audio": 9,
        "edits": 11,
        "engines": 3,
        "recordings": 4,
        "voices": 5,
        "books": 4,
        "media": 7,
        "models": 20,
    }
    groups = client.get(URL + "/other/items", params={"sort": "recent"}).json()["items"]
    assert any(row["name"] == "misc" and row["bytes"] == 6 for row in groups)
    assert any(row["name"] == "Other files" and row["bytes"] >= 5 for row in groups)
    models_page = client.get(URL + "/models/items").json()["items"]
    assert {(row["name"], row["bytes"]) for row in models_page} == {(pack, 13), (pack + " (included with the app)", 7)}


def test_stale_locked_and_unknown_export_removals_preserve_files(
    services: Services, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    job = "f" * 32
    folder = services.settings.path("exports", job)
    path = folder / "example.wav"
    path.write_bytes(b"first")
    with services.db.connect() as conn:
        conn.execute(
            "INSERT INTO jobs VALUES (?,'export','succeeded',1,'','{}',?,NULL,'now','now')",
            (job, '{"filename":"example.wav"}'),
        )
    changed = client.get(URL + "/exports/items").json()["items"][0]
    path.write_bytes(b"changed length")
    assert client.post(URL + "/cleanup", json={"category": "exports", "itemId": changed["id"]}).status_code == 409
    assert client.post(URL + "/cleanup", json={"category": "exports", "itemId": "0" * 64}).status_code == 409
    item = client.get(URL + "/exports/items").json()["items"][0]
    unlink = Path.unlink

    def deny(target: Path, missing_ok: bool = False) -> None:
        if target == path:
            raise PermissionError("in use")
        unlink(target, missing_ok=missing_ok)

    monkeypatch.setattr(Path, "unlink", deny)
    report = client.post(URL + "/cleanup", json={"category": "exports", "itemId": item["id"]}).json()
    assert report["failedEntries"] == 1 and report["recoveredBytes"] == 0 and path.read_bytes() == b"changed length"


def test_walk_handles_disappearing_unreadable_and_special_entries(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = tmp_path / "managed"
    root.mkdir()
    ignored, blocked, special = root / "ignored", root / "blocked", root / "pipe"
    for leaf in (ignored, blocked, special):
        leaf.touch()
    (tmp_path / "external").write_bytes(b"outside the inventory")
    assert regular(tmp_path / "external", root) is None
    assert regular(root / ".." / "external", root) is None
    assert regular(root / "missing", root) is None
    assert regular(ignored / "child", root) is None
    original = Path.lstat

    def inspect(path: Path) -> os.stat_result:
        if path == special:
            info = list(original(path))
            info[0] = stat.S_IFIFO
            return os.stat_result(info, {"st_file_attributes": 0})
        if path == blocked:
            raise PermissionError
        return original(path)

    monkeypatch.setattr(Path, "lstat", inspect)
    errors: list[Path] = []
    assert list(files_under(root, {ignored}, errors)) == [] and errors == [blocked]
    assert list(files_under(blocked / "child", set(), errors)) == [] and errors[-1] == blocked / "child"
    assert list(files_under(root / "gone", set(), errors)) == []


def test_grouped_timestamps_keep_the_most_recent_modification() -> None:
    group = Snapshot()
    for timestamp in (None, "2026-01-05", "2026-01-01", "2026-01-08", None):
        group.add("models", "pack", "Voice pack", 10, timestamp)
    result = group.items["models"]["pack"]
    assert (result.touched, result.bytes) == ("2026-01-08", 50)


def test_remote_address_cannot_manage_host_storage(services: Services) -> None:
    remote = Request({"type": "http", "client": ("192.0.2.1", 51223)})
    with pytest.raises(ForbiddenError, match="computer running TTSNative"):
        require_host(remote, services)
