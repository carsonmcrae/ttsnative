# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify protection and restore with synthetic manuscripts and profiles.

Scope: Host routes, save coalescing, recoverability, authorization and simulated write failures.
Does NOT belong: Packaged desktop lifecycle or real user files.
"""

from __future__ import annotations

import errno
import json
import zipfile
from pathlib import Path
from threading import Event, Thread
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient

from conftest import wait_job
from ltts import manuscript_backup, manuscript_backup_archive, manuscript_backup_paths
from ltts.app import create_app
from ltts.container import Services, build_services
from ltts.manuscript_backup_picker import can_choose_directory

PROTECTION = "/api/recovery/manuscripts"
MANUSCRIPTS = "/api/manuscripts"


def start(client: TestClient, title: str = "CON — 夏の本") -> dict[str, Any]:
    response = client.post(MANUSCRIPTS, json={"title": title})
    assert response.status_code == 201
    return dict(response.json())


def save(client: TestClient, original: dict[str, Any], chapters: list[dict[str, Any]]) -> dict[str, Any]:
    response = client.put(
        f"{MANUSCRIPTS}/{original['id']}",
        json={
            "revision": original["revision"],
            "title": original["title"],
            "author": "Writer Ω",
            "chapters": chapters,
        },
    )
    assert response.status_code == 200
    return dict(response.json())


def backup_status(client: TestClient) -> dict[str, Any]:
    response = client.get(PROTECTION)
    assert response.status_code == 200
    return dict(response.json())


def archives(directory: Path) -> list[Path]:
    return list(directory.glob("Manuscript-*/*.ttsnative-manuscript.zip"))


def test_deleting_draft_preserves_external_backup_and_finished_audio(client: TestClient, tmp_path: Path) -> None:
    location = tmp_path / "preserved"
    assert client.put(PROTECTION, json={"enabled": True, "directory": str(location)}).status_code == 200
    initial = start(client, "Preserved draft")
    current = save(client, initial, [{**initial["chapters"][0], "text": "The rain stopped."}])
    assert client.post(f"{PROTECTION}/backup", json={"manuscriptId": current["id"]}).status_code == 200
    protected = {path: path.read_bytes() for path in archives(location)}
    assert protected
    entry = f"{MANUSCRIPTS}/{current['id']}"
    preview = client.post(entry + "/read", params={"authoring_preview": True}).json()["id"]
    started = client.post("/api/exports", json={"documentId": preview, "voiceId": "kokoro:alpha", "format": "wav"})
    assert started.status_code == 202
    job = started.json()["id"]
    assert wait_job(client, job)["status"] == "succeeded"
    download = f"/api/exports/{job}/download"
    wav = client.get(download).content
    assert wav.startswith(b"RIFF")
    assert client.delete(entry, params={"expected_revision": current["revision"]}).status_code == 204
    draft = {key: current[key] for key in ("revision", "title", "author", "chapters")}
    assert client.put(entry, json=draft).status_code == 404
    assert client.get(f"/api/documents/{preview}").status_code == 200
    assert client.get(download).content == wav
    assert {path: path.read_bytes() for path in archives(location)} == protected


def test_protection_roundtrip_and_history(client: TestClient, services: Services, tmp_path: Path) -> None:
    protection = services.manuscript_protection
    protection.sync()
    location = tmp_path / "manuscript-backups"
    state = backup_status(client)
    assert state == {
        "enabled": True,
        "directory": str(location),
        "error": None,
        "manuscripts": [],
        "canChooseDirectory": can_choose_directory(),
    }
    assert location.is_dir()

    original = start(client)
    chapters = [
        {**original["chapters"][0], "title": "Élan", "text": "\n### Héading\n\n**bold** and _italic_\n\n"},
        {"id": "a" * 32, "title": "Prelude", "text": "序章\n\n> One\n\n- Two"},
    ]
    original = save(client, original, chapters[::-1])
    original_location = f"{MANUSCRIPTS}/{original['id']}"
    assert backup_status(client)["manuscripts"][0]["state"] == "pending"

    # Save a deletion in the same batch before the first background reconciliation.
    latest = save(client, original, chapters[:1])
    protection.sync()
    state = backup_status(client)
    assert state["manuscripts"][0]["state"] == "current"
    assert state["manuscripts"][0]["backupRevision"] == latest["revision"]
    assert state["manuscripts"][0]["lastSuccessfulAt"] is not None
    snapshots = client.get(f"{PROTECTION}/snapshots").json()
    assert [item["revision"] for item in snapshots] == [latest["revision"], original["revision"]]
    earlier = snapshots[1]["id"]
    assert client.get(f"{PROTECTION}/snapshots/{earlier}/preview").json() == original

    recovered = client.post(f"{PROTECTION}/snapshots/{earlier}/restore")
    assert recovered.status_code == 201
    copy = recovered.json()
    assert copy["id"] != original["id"]
    assert copy["title"] == f"{original['title']} (recovered)"
    assert copy["author"] == original["author"]
    assert copy["chapters"] == original["chapters"]
    assert client.get(original_location).json() == latest

    source = location / f"Manuscript-{original['id']}" / f"{earlier.split('-')[1]}.ttsnative-manuscript.zip"
    raw = source.read_bytes()
    with zipfile.ZipFile(source) as zipped:
        assert zipped.read("Chapters/001.md").decode() == f"# Prelude\n\n{chapters[1]['text']}"
        assert "**bold** and _italic_" in zipped.read("Chapters/002.md").decode()
    with services.db.connect() as conn:
        conn.execute("DELETE FROM manuscripts WHERE id=?", (original["id"],))
    assert client.get(original_location).status_code == 404
    assert path_has_revision(client, earlier, original["revision"])
    assert source.read_bytes() == raw
    assert_fresh_roundtrip(services, tmp_path, original, raw)


def assert_fresh_roundtrip(services: Services, tmp_path: Path, original: dict[str, Any], raw: bytes) -> None:
    fresh_path = tmp_path / "fresh"
    fresh_settings = type(services.settings)(
        **{
            **services.settings.model_dump(),
            "data_dir": fresh_path / "data",
            "manuscript_backup_dir": fresh_path / "external",
        }
    )
    fresh = build_services(fresh_settings, isolate_extraction=False, engine_factory=lambda *_: [])
    app = create_app(fresh_settings, services=fresh)
    with TestClient(app, headers={"X-LTTS-Client": "web"}) as other:
        assert other.get(MANUSCRIPTS).json() == []
        inspected = other.post(f"{PROTECTION}/inspect-upload", content=raw)
        assert inspected.status_code == 200
        assert inspected.json()["title"] == original["title"]
        assert inspected.json()["revision"] == original["revision"]
        assert other.get(MANUSCRIPTS).json() == []
        restored = other.post(f"{PROTECTION}/restore-upload", content=raw)
        assert restored.status_code == 201
        assert restored.json() == original
        assert other.get(f"{MANUSCRIPTS}/{original['id']}").json() == original


def path_has_revision(client: TestClient, snapshot: str, revision: int) -> bool:
    return any(
        item["id"] == snapshot and item["revision"] == revision for item in client.get(f"{PROTECTION}/snapshots").json()
    )


def test_destination_switch_and_disable(client: TestClient, services: Services, tmp_path: Path) -> None:
    book = start(client)
    protection = services.manuscript_protection
    protection.sync()
    first_root = Path(backup_status(client)["directory"])
    first = archives(first_root)
    assert len(first) == 1

    response = client.put(PROTECTION, json={"enabled": False})
    assert response.status_code == 200
    assert response.json()["directory"] == str(first_root)
    changed = save(client, book, [{**book["chapters"][0], "text": "A newer save."}])
    protection.sync()
    assert archives(first_root) == first
    assert backup_status(client)["manuscripts"][0]["state"] == "disabled"

    manual = client.post(f"{PROTECTION}/backup", json={"manuscriptId": changed["id"]})
    assert manual.status_code == 200
    assert manual.json()["manuscripts"][0]["state"] == "current"
    assert len(archives(first_root)) == 2
    assert client.get(f"{PROTECTION}/snapshots").json()[0]["manual"] is True
    assert client.post(f"{PROTECTION}/backup", json={"manuscriptId": changed["id"]}).status_code == 200
    assert len(archives(first_root)) == 2

    second = tmp_path / "Other drive"
    response = client.put(PROTECTION, json={"enabled": True, "directory": str(second)})
    assert response.status_code == 200
    assert response.json()["manuscripts"][0]["state"] == "pending"
    protection.sync()
    assert len(archives(second)) == 2
    assert len(archives(first_root)) == 2
    assert client.put(PROTECTION, json={"enabled": True, "directory": None}).json()["directory"] == str(first_root)


@pytest.mark.parametrize("failure", [errno.ENOSPC, errno.EACCES])
def test_interrupted_backup_leaves_primary_and_previous_copy(
    client: TestClient,
    services: Services,
    monkeypatch: pytest.MonkeyPatch,
    failure: int,
) -> None:
    protection = services.manuscript_protection
    book = start(client)
    protection.sync()
    folder = Path(backup_status(client)["directory"])
    previous = archives(folder)[0]
    bytes_before = previous.read_bytes()
    changed = save(client, book, [{**book["chapters"][0], "text": "Text saved past the failure."}])

    def interrupt(_descriptor: int) -> None:
        raise OSError(failure, "simulated")

    with monkeypatch.context() as patch:
        patch.setattr(manuscript_backup_archive.os, "fsync", interrupt)
        protection.sync()
    assert client.get(f"{MANUSCRIPTS}/{book['id']}").json() == changed
    assert previous.read_bytes() == bytes_before
    assert len(archives(folder)) == 1
    assert not list(folder.glob("Manuscript-*/*.tmp"))
    assert backup_status(client)["manuscripts"][0]["state"] == "failed"
    assert backup_status(client)["manuscripts"][0]["backupRevision"] == book["revision"]

    # Rebuild the service with the same SQLite state, with no in-memory work queue.
    restarted = manuscript_backup.ManuscriptProtection(services.settings, services.db)
    restarted.sync()
    assert restarted.status().manuscripts[0].state == "current"
    assert restarted.status().manuscripts[0].backup_revision == changed["revision"]


def test_concurrent_commit_is_picked_up_after_an_inflight_snapshot(
    client: TestClient,
    services: Services,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    protection = services.manuscript_protection
    book = start(client)
    writer_entered = Event()
    permit_writer = Event()
    write = manuscript_backup.write_snapshot

    def delay(*args: Any, **kwargs: Any) -> Any:
        writer_entered.set()
        assert permit_writer.wait(5)
        return write(*args, **kwargs)

    monkeypatch.setattr(manuscript_backup, "write_snapshot", delay)
    worker = Thread(target=protection.sync)
    worker.start()
    try:
        assert writer_entered.wait(5)
        newer = save(client, book, [{**book["chapters"][0], "text": "A concurrent revision."}])
        assert backup_status(client)["manuscripts"][0]["state"] == "pending"
    finally:
        permit_writer.set()
        worker.join(5)
    assert not worker.is_alive()
    interim = backup_status(client)["manuscripts"][0]
    assert interim["state"] == "pending"
    assert interim["backupRevision"] == book["revision"]
    protection.sync()
    assert backup_status(client)["manuscripts"][0]["backupRevision"] == newer["revision"]


def test_locked_or_replaced_directory_recovers(
    client: TestClient,
    services: Services,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    start(client)
    folder = tmp_path / "Detached drive folder"
    assert client.put(PROTECTION, json={"enabled": True, "directory": str(folder)}).status_code == 200
    resolve = manuscript_backup.safe_directory

    def unavailable(path: Path, *args: Any, **kwargs: Any) -> Path:
        if kwargs.get("create"):
            raise FileNotFoundError("simulated unavailable drive")
        return resolve(path, *args, **kwargs)

    with monkeypatch.context() as patch:
        patch.setattr(manuscript_backup, "safe_directory", unavailable)
        services.manuscript_protection.sync()
        assert backup_status(client)["manuscripts"][0]["state"] == "failed"
        assert client.post(f"{PROTECTION}/backup", json={}).status_code == 409
        assert client.put(PROTECTION, json={"enabled": False}).status_code == 200
    assert client.put(PROTECTION, json={"enabled": True}).status_code == 200
    services.manuscript_protection.sync()
    assert backup_status(client)["manuscripts"][0]["state"] == "current"


def test_inspection_and_restore_reject_damaged_or_future_format(
    client: TestClient,
    services: Services,
    tmp_path: Path,
) -> None:
    book = start(client)
    services.manuscript_protection.sync()
    state = backup_status(client)
    path = archives(Path(state["directory"]))[0]
    with zipfile.ZipFile(path) as zipped:
        entries = {name: zipped.read(name) for name in zipped.namelist()}
    damaged = tmp_path / "fake.zip"
    with zipfile.ZipFile(damaged, "w") as zipped:
        for name, data in entries.items():
            zipped.writestr(name, b"Changed content" if name == "Chapters/001.md" else data)
    path.write_bytes(damaged.read_bytes())

    snapshot = client.get(f"{PROTECTION}/snapshots").json()[0]["id"]
    assert (
        client.post(f"{PROTECTION}/snapshots/{snapshot}/restore").json()["error"]["code"] == "manuscript_backup_invalid"
    )
    assert backup_status(client)["manuscripts"][0]["state"] == "pending"
    assert client.get(MANUSCRIPTS).json()[0]["id"] == book["id"]
    assert client.post(f"{PROTECTION}/restore-upload", content=b"interrupted").status_code == 409
    entries["manifest.json"] = json.dumps({"format": "ttsnative.manuscript/500"}).encode()
    with zipfile.ZipFile(damaged, "w") as zipped:
        for name, data in entries.items():
            zipped.writestr(name, data)
    rejected = client.post(f"{PROTECTION}/inspect-upload", content=damaged.read_bytes())
    assert rejected.json()["error"]["code"] == "manuscript_backup_format"

    # Detecting invalid data never overwrites or replaces the damaged file. A new copy is published.
    services.manuscript_protection.sync()
    assert backup_status(client)["manuscripts"][0]["state"] == "current"
    assert len(archives(Path(state["directory"]))) == 2


def test_settings_path_does_not_allow_primary_data_or_traversal(
    client: TestClient,
    services: Services,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for path in ("relative", str(services.settings.data_dir / "private"), str(tmp_path / ".." / "traversed")):
        invalid = client.put(PROTECTION, json={"enabled": True, "directory": path})
        assert invalid.status_code == 409
        assert invalid.json()["error"]["code"] == "manuscript_backup_location"

    calls = []
    monkeypatch.setattr(manuscript_backup, "show_directory", calls.append)
    assert client.post(f"{PROTECTION}/open").status_code == 204
    assert calls == [tmp_path / "manuscript-backups"]
    assert calls[0].is_dir()
    assert client.get(f"{PROTECTION}/snapshots/invalid/preview").status_code == 422
    assert client.get(f"{PROTECTION}/snapshots/{'0' * 32}-{'0' * 32}/preview").status_code == 404


def test_destination_default_uses_disposable_documents(
    monkeypatch: pytest.MonkeyPatch, services: Services, tmp_path: Path
) -> None:
    settings = services.settings.model_copy(update={"env": "production"})
    documents = tmp_path / "Localized Documents"
    monkeypatch.setattr(manuscript_backup_paths, "sys", SimpleNamespace(platform="win32"))
    monkeypatch.setattr(manuscript_backup_paths, "_windows_documents", lambda: documents)
    assert manuscript_backup_paths.default_directory(settings) == documents / "TTSNative" / "Manuscript Backups"


def test_remote_clients_cannot_use_manuscript_protection(services: Services) -> None:
    app = create_app(services.settings, services=services)
    with TestClient(app, client=("192.0.2.3", 54321), headers={"X-LTTS-Client": "web"}) as remote:
        assert remote.get(PROTECTION).status_code == 403
        assert remote.put(PROTECTION, json={"enabled": False}).status_code == 403
        assert remote.post(f"{PROTECTION}/choose-directory").status_code == 403
        assert remote.post(f"{PROTECTION}/inspect-upload", content=b"archive").status_code == 403


def test_folder_failure_is_visible_and_disable_preserves_copies(
    client: TestClient,
    services: Services,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    start(client)
    protection = services.manuscript_protection
    protection.sync()
    root = Path(backup_status(client)["directory"])
    established = archives(root)[0]
    source = established.read_bytes()

    def inaccessible(*_args: Any, **_kwargs: Any) -> Path:
        raise PermissionError("simulated folder unavailable")

    with monkeypatch.context() as patch:
        patch.setattr(manuscript_backup, "safe_directory", inaccessible)
        assert backup_status(client)["manuscripts"][0]["state"] == "failed"
        assert client.get(f"{PROTECTION}/snapshots").status_code == 409
        assert client.post(f"{PROTECTION}/open").status_code == 409
        assert client.get(f"{PROTECTION}/snapshots/{'0' * 32}-{'0' * 32}/preview").status_code == 409
        assert client.put(PROTECTION, json={"enabled": True}).status_code == 409
        disabled = client.put(PROTECTION, json={"enabled": False})
        assert disabled.status_code == 200
        assert disabled.json()["manuscripts"][0]["state"] == "disabled"
    assert established.read_bytes() == source
    assert client.post(f"{PROTECTION}/backup", json={"manuscriptId": "0" * 32}).status_code == 404


def test_upload_rejects_a_declared_partial_copy(client: TestClient) -> None:
    response = client.post(f"{PROTECTION}/restore-upload", content=b"short", headers={"Content-Length": "50"})
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "manuscript_backup_partial"
    assert client.get(MANUSCRIPTS).json() == []
