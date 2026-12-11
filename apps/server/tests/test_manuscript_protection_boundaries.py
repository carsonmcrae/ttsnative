# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify external manuscript archive and filesystem boundaries.

Scope: Format validation, safe destinations, default folders and retention.
Does NOT belong: Measuring application performance or running a desktop installer.
"""

from __future__ import annotations

import ctypes
import hashlib
import sqlite3
import stat
import subprocess
import zipfile
from datetime import UTC, datetime, timedelta
from pathlib import Path
from threading import Event
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient

from ltts import manuscript_backup
from ltts import manuscript_backup_archive as archive
from ltts import manuscript_backup_index as index
from ltts import manuscript_backup_paths as paths
from ltts.config import Settings
from ltts.container import Services
from ltts.errors import ConflictError
from ltts.manuscript_models import Manuscript


def test_agent_manuscript_backup_grants_keep_path_configuration_in_the_app(agent_client: TestClient) -> None:
    prefix = "/api/agent/v1"
    catalog = agent_client.get(f"{prefix}/operations").json()["operations"]
    operations = {
        item["name"].removeprefix("manuscript_backups_"): (item["access"], item["transfer"])
        for item in catalog
        if item["name"].startswith("manuscript_backups_")
    }
    assert operations == {
        "status": ("read", "json"),
        "list": ("read", "json"),
        "preview": ("read", "json"),
        "create": ("confirm", "json"),
        "restore": ("confirm", "json"),
        "inspect_upload": ("read", "upload"),
        "restore_upload": ("confirm", "upload"),
    }
    wrong_grant = {"X-LTTS-Confirm-Operation": "manuscript_backups_restore"}
    restore = agent_client.post(f"{prefix}/actions/manuscript_backups_restore_upload", headers=wrong_grant)
    assert restore.status_code == 403 and restore.json()["error"]["code"] == "operation_confirmation_required"


def sample() -> Manuscript:
    return Manuscript(
        id="a" * 32,
        title="A quiet draft",
        author="Writer",
        revision=3,
        updated_at="2026-12-03T14:00:00+00:00",
        created_at="2026-12-02T14:00:00+00:00",
        created_at_inferred=False,
        word_count=2,
        chapter_count=1,
        chapters=[{"id": "b" * 32, "title": "A beginning", "text": "**Two** words"}],
    )


@pytest.fixture
def snapshot(tmp_path: Path) -> tuple[Path, archive.SnapshotManifest]:
    manifest = archive.write_snapshot(tmp_path, sample(), manual=False, reserve_mb=0)
    return tmp_path / f"{manifest.id}{archive.EXTENSION}", manifest


def _contents(path: Path) -> dict[str, bytes]:
    with zipfile.ZipFile(path) as zipped:
        return {name: zipped.read(name) for name in zipped.namelist()}


def _replace(path: Path, contents: dict[str, bytes]) -> None:
    with zipfile.ZipFile(path, "w") as zipped:
        for name, content in contents.items():
            zipped.writestr(name, content)


@pytest.mark.parametrize("damage", ["no manifest", "list manifest", "wrong names", "too many entries", "duplicate ids"])
def test_rejects_wrong_zip_shape(snapshot: tuple[Path, archive.SnapshotManifest], damage: str) -> None:
    path, manifest = snapshot
    contents = _contents(path)
    if damage == "no manifest":
        del contents["manifest.json"]
    elif damage == "list manifest":
        contents["manifest.json"] = b"[]"
    elif damage == "wrong names":
        contents["../chapter.md"] = contents.pop("Chapters/001.md")
    elif damage == "too many entries":
        contents.update({str(i): b"x" for i in range(120)})
    else:
        manifest.chapters.append(manifest.chapters[0])
        contents["manifest.json"] = manifest.model_dump_json().encode()
        contents["Chapters/002.md"] = contents["Chapters/001.md"]
    _replace(path, contents)
    with pytest.raises(ConflictError, match="incomplete or damaged"):
        archive.verify_snapshot(path, 2_000)


def test_prefix_must_agree_with_manifest(snapshot: tuple[Path, archive.SnapshotManifest]) -> None:
    path, manifest = snapshot
    contents = _contents(path)
    contents["Chapters/001.md"] = b"# An unrelated chapter\n\nTwo words"
    manifest.chapters[0].sha256 = hashlib.sha256(contents["Chapters/001.md"]).hexdigest()
    contents["manifest.json"] = manifest.model_dump_json().encode()
    _replace(path, contents)
    with pytest.raises(ConflictError, match="incomplete or damaged"):
        archive.restore_snapshot(path, 2000)


def test_archive_limits_apply_before_reads(
    snapshot: tuple[Path, archive.SnapshotManifest], monkeypatch: pytest.MonkeyPatch
) -> None:
    path, _ = snapshot
    with pytest.raises(ConflictError, match="text limit"):
        archive.restore_snapshot(path, 2)
    with monkeypatch.context() as patch:
        patch.setattr(archive, "_MAX_MANIFEST", 1)
        with pytest.raises(ConflictError, match="incomplete or damaged"):
            archive.inspect_snapshot(path)
    monkeypatch.setattr(archive, "MAX_ARCHIVE_BYTES", 1)
    for read in (archive.inspect_snapshot, lambda path: archive.restore_snapshot(path, 1000)):
        with pytest.raises(ConflictError, match="incomplete or damaged"):
            read(path)


def test_non_archive_and_interrupted_publication(
    snapshot: tuple[Path, archive.SnapshotManifest], monkeypatch: pytest.MonkeyPatch
) -> None:
    path, _ = snapshot
    original = path.read_bytes()

    def refuse(_self: Path, _destination: Path) -> Path:
        raise PermissionError("simulated antivirus lock")

    monkeypatch.setattr(Path, "replace", refuse)
    with pytest.raises(PermissionError):
        archive.write_snapshot(path.parent, sample(), manual=False, reserve_mb=0)
    assert list(path.parent.iterdir()) == [path]
    assert path.read_bytes() == original
    path.write_bytes(b"not a backup")
    with pytest.raises(ConflictError, match="incomplete or damaged"):
        archive.inspect_snapshot(path)


def test_manifest_filenames_and_backup_retention(
    snapshot: tuple[Path, archive.SnapshotManifest],
) -> None:
    _, manifest = snapshot
    now = datetime(2026, 12, 3, tzinfo=UTC)
    ordered = [(Path(str(i)), manifest.model_copy(update={"backed_up_at": now - timedelta(days=i)})) for i in range(80)]
    manual = Path("manual")
    ordered.insert(9, (manual, manifest.model_copy(update={"manual": True})))
    discarded = set(index.automatic_retention(ordered))
    assert discarded
    assert manual not in discarded
    assert all(Path(str(i)) not in discarded for i in range(14))
    assert all(Path(str(i)) in discarded for i in range(61, 80))
    same_day = [(Path(str(i)), manifest) for i in range(12)]
    assert set(index.automatic_retention(same_day)) == {Path(str(i)) for i in range(8, 12)}


def test_damaged_or_mismatched_snapshots_are_not_current(services: Services, tmp_path: Path) -> None:
    protection = services.manuscript_protection
    from ltts.manuscript_store import insert_manuscript

    with services.db.connect() as conn:
        insert_manuscript(conn, sample(), "saved")
    root = tmp_path / "manuscript-backups"
    folder = root / f"Manuscript-{sample().id}"
    folder.mkdir(parents=True)
    archive.write_snapshot(folder, sample(), manual=False, reserve_mb=0)
    path = next(folder.iterdir())
    mismatched = path.rename(folder / ("c" * 32 + archive.EXTENSION))
    renamed = folder / ("My own archive" + archive.EXTENSION)
    renamed.write_bytes(mismatched.read_bytes())
    (root / "Manuscript-other").mkdir()
    (folder / ("d" * 32 + archive.EXTENSION)).mkdir()
    (folder / "ignored.txt").touch()
    assert protection.status().manuscripts[0].state == "pending"
    assert [item.compatible for item in protection.snapshots()] == [False]
    assert protection.read_upload(renamed)[1] == sample()  # A user-renamed file remains independently restorable.
    with pytest.raises(ConflictError, match="identifiers"):
        protection.read(f"{sample().id}-{'c' * 32}")


def test_platform_documents_folder_adapters(
    settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    home = tmp_path / "home"
    cfg = tmp_path / "config"
    cfg.mkdir()
    monkeypatch.setenv("XDG_CONFIG_HOME", str(cfg))
    assert paths._xdg_documents(home) == home / "Documents"
    data = cfg / "user-dirs.dirs"
    data.write_text('# Comment\nXDG_DOCUMENTS_DIR="relative"\n', encoding="utf-8")
    assert paths._xdg_documents(home) == home / "Documents"
    data.write_text('XDG_DOCUMENTS_DIR="$HOME/Works in progress"\n', encoding="utf-8")
    monkeypatch.setattr(Path, "home", staticmethod(lambda: home))
    settings = settings.model_copy(update={"env": "production"})
    monkeypatch.setattr(paths, "sys", SimpleNamespace(platform="linux"))
    assert paths.default_directory(settings) == home / "Works in progress" / "TTSNative" / "Manuscript Backups"
    monkeypatch.setattr(paths, "sys", SimpleNamespace(platform="darwin"))
    assert paths.default_directory(settings) == home / "Documents" / "TTSNative" / "Manuscript Backups"


def test_windows_known_folder_uses_windows_owned_allocation(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    buffer = ctypes.create_unicode_buffer(str(tmp_path))
    freed = []

    def fill(_guid: Any, _flags: int, _token: Any, pointer: Any) -> int:
        ctypes.cast(pointer, ctypes.POINTER(ctypes.c_wchar_p))[0] = ctypes.cast(buffer, ctypes.c_wchar_p)
        return 0

    calls = []
    shell = SimpleNamespace(SHGetKnownFolderPath=fill)
    ole = SimpleNamespace(
        CoTaskMemFree=freed.append, CoInitializeEx=lambda *_: 0, CoUninitialize=lambda: calls.append("closed")
    )
    windows = SimpleNamespace(shell32=shell, ole32=ole)
    monkeypatch.setattr(ctypes, "windll", None, raising=False)
    with pytest.raises(OSError, match="unavailable"):
        paths._windows_documents()
    monkeypatch.setattr(ctypes, "windll", windows, raising=False)
    assert paths._windows_documents() == tmp_path
    shell.SHGetKnownFolderPath = lambda *_: -1
    with pytest.raises(OSError, match="unavailable"):
        paths._windows_documents()
    shell.SHGetKnownFolderPath = lambda *_: 0
    with pytest.raises(OSError, match="unavailable"):
        paths._windows_documents()
    assert len(freed) == 3
    ole.CoInitializeEx = lambda *_: -1
    with pytest.raises(OSError, match="unavailable"):
        paths._windows_documents()
    ole.CoInitializeEx = lambda *_: paths._RPC_E_CHANGED_MODE
    shell.SHGetKnownFolderPath = fill
    assert paths._windows_documents() == tmp_path
    assert len(freed) == 4
    assert len(calls) == 3


def test_file_managers_use_validated_paths(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    calls = []
    monkeypatch.setattr(paths, "sys", SimpleNamespace(platform="win32"))
    monkeypatch.setattr(paths.os, "startfile", calls.append, raising=False)
    paths.show_directory(tmp_path)
    assert calls == [tmp_path]
    monkeypatch.setattr(paths, "sys", SimpleNamespace(platform="darwin"))
    monkeypatch.setattr(paths.shutil, "which", lambda command: f"/test/{command}")
    monkeypatch.setattr(paths.subprocess, "run", lambda argv, **_: calls.append(argv))
    paths.show_directory(tmp_path)
    assert calls[-1] == ["/test/open", str(tmp_path)]

    def fail(*_args: Any, **_kwargs: Any) -> None:
        raise subprocess.CalledProcessError(1, ["xdg-open"])

    monkeypatch.setattr(paths, "sys", SimpleNamespace(platform="linux"))
    monkeypatch.setattr(paths.subprocess, "run", fail)
    with pytest.raises(ConflictError, match="file manager"):
        paths.show_directory(tmp_path)
    monkeypatch.setattr(paths.shutil, "which", lambda _: None)
    with pytest.raises(ConflictError, match="file manager"):
        paths.show_directory(tmp_path)


def test_rejects_directory_redirects_and_non_regular_files(
    settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    target = tmp_path / "untrusted"
    path_stat = Path.lstat

    def redirected(path: Path, *args: Any, **kwargs: Any) -> Any:
        if path == target:
            return SimpleNamespace(st_mode=stat.S_IFDIR, st_reparse_tag=0xA0000003)
        return path_stat(path, *args, **kwargs)

    monkeypatch.setattr(Path, "lstat", redirected)
    with pytest.raises(ConflictError, match="without links or junctions"):
        paths.safe_directory(target / "subfolder", settings, create=True)
    assert paths.file_stat(target) is None
    assert paths._unsafe(SimpleNamespace(st_mode=stat.S_IFLNK))


def test_worker_startup_and_shutdown_preserve_existing_draft(
    services: Services,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from ltts.manuscript_store import insert_manuscript

    backup = tmp_path / "isolated external"
    settings = services.settings.model_copy(update={"env": "production", "manuscript_backup_dir": backup})
    protection = manuscript_backup.ManuscriptProtection(settings, services.db)
    with services.db.connect() as conn:
        insert_manuscript(conn, sample(), "saved")
    original_sync = protection.sync
    first_call = Event()
    backed_up = Event()

    def retry() -> None:
        if not first_call.is_set():
            first_call.set()
            raise sqlite3.OperationalError("simulated database busy")
        original_sync()
        backed_up.set()

    monkeypatch.setattr(protection, "sync", retry)
    monkeypatch.setattr(manuscript_backup, "_INTERVAL_SECONDS", 0.02)
    monkeypatch.setattr(manuscript_backup, "_COALESCE_SECONDS", 0.01)
    protection.start()
    try:
        assert first_call.wait(4)
        assert backed_up.wait(4)
        backed_up.clear()
        protection.saved()
        assert backed_up.wait(4)
        assert protection.status().manuscripts[0].state == "current"
    finally:
        protection.close()
    assert protection._worker is not None
    assert not protection._worker.is_alive()


def test_managed_roots_match_app_erase_and_installer_layout(
    settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    local = tmp_path / "Local"
    roaming = tmp_path / "Roaming"
    installed = tmp_path / "Program Files" / "TTSNative"
    desktop = Settings(
        env="test",
        agent_kind="desktop",
        agent_launcher=str(installed / "ttsnative.exe"),
        data_dir=tmp_path / "packaged virtual root" / "data",
        models_dir=tmp_path / "downloaded models",
        engines_dir=tmp_path / "downloaded engines",
        bundled_models_dir=tmp_path / "bundled models",
        error_log_dir=tmp_path / "rotating logs",
        agent_discovery_dir=tmp_path / "agent state",
    )
    monkeypatch.setattr(paths, "sys", SimpleNamespace(platform="win32"))
    monkeypatch.setenv("LOCALAPPDATA", str(local))
    monkeypatch.setenv("APPDATA", str(roaming))
    for target in (
        local / "com.ttsnative.desktop" / "logs",
        roaming / "com.ttsnative.desktop" / "manuscripts",
        local / "Packages" / "CarsonMcRae.TTSNative_example" / "LocalState" / "backups",
        desktop.data_dir.parent / "tools",
        installed / "runtime" / "backup",
        tmp_path / "downloaded models" / "backup",
        tmp_path / "downloaded engines" / "backup",
        tmp_path / "bundled models" / "backup",
        tmp_path / "rotating logs" / "backup",
        tmp_path / "agent state" / "backup",
    ):
        with pytest.raises(ConflictError, match="outside TTSNative"):
            paths.safe_directory(target, desktop, create=True)
        assert not target.exists()
    monkeypatch.delenv("LOCALAPPDATA", raising=False)
    monkeypatch.delenv("APPDATA", raising=False)
    external = tmp_path / "Author Documents" / "Manuscript Backups"
    assert paths.safe_directory(external, desktop, create=True) == external
    assert external.is_dir()
    monkeypatch.setattr(paths, "sys", SimpleNamespace(platform="linux"))
    assert paths.safe_directory(external, settings) == external


def test_many_autosaves_keep_latest_and_bounded_recent_history(services: Services, tmp_path: Path) -> None:
    from ltts.manuscript_store import insert_manuscript

    protection = services.manuscript_protection
    draft = sample()
    with services.db.connect() as conn:
        insert_manuscript(conn, draft, "saved")
    for revision in range(draft.revision, 14):
        with services.db.connect() as conn:
            conn.execute(
                "UPDATE manuscripts SET revision=?,updated_at=? WHERE id=?",
                (revision, f"2026-12-03T15:00:{revision:02}+00:00", draft.id),
            )
        protection.sync()
    snapshots = protection.snapshots()
    assert [info.revision for info in snapshots] == list(range(13, 5, -1))
    assert protection.status().manuscripts[0].state == "current"
    with services.db.connect() as conn:
        conn.execute("UPDATE manuscripts SET revision=14 WHERE id=?", (draft.id,))
    pending = protection.status().manuscripts[0]
    assert pending.state == "pending"
    assert pending.backup_revision == 13

    # If a badly adjusted clock gives the new copy an older write date, pruning must still keep it.
    original_write = manuscript_backup.write_snapshot

    def write_with_earlier_clock(*args: Any, **kwargs: Any) -> archive.SnapshotManifest:
        from unittest.mock import patch

        with patch.object(archive, "datetime", SimpleNamespace(now=lambda _: datetime(2026, 12, 3, tzinfo=UTC))):
            return original_write(*args, **kwargs)

    from unittest.mock import patch

    with patch.object(manuscript_backup, "write_snapshot", write_with_earlier_clock):
        protection.sync()
    assert protection.status().manuscripts[0].state == "current"
    assert len(list(tmp_path.glob("manuscript-backups/Manuscript-*/*.zip"))) <= 9


def test_snapshot_lost_after_directory_scan_is_unavailable(
    snapshot: tuple[Path, archive.SnapshotManifest],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    path, _ = snapshot
    path.unlink()
    with pytest.raises(ConflictError, match="unavailable"):
        index.snapshot_metadata(path)


def test_invalid_backup_ids_and_deleted_book_during_scan(
    services: Services,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from ltts.errors import NotFoundError
    from ltts.manuscript_store import insert_manuscript

    book = sample()
    protection = services.manuscript_protection
    with services.db.connect() as conn:
        insert_manuscript(conn, book, "saved")
    observed = protection._books()
    with services.db.connect() as conn:
        conn.execute("DELETE FROM manuscripts WHERE id=?", (book.id,))
    monkeypatch.setattr(protection, "_books", lambda *_: observed)
    protection.sync()
    assert protection.snapshots() == []
    with pytest.raises(ConflictError, match="invalid identifier"):
        protection.read("../unsafe")
    with pytest.raises(NotFoundError, match="unavailable"):
        protection.read(f"{book.id}-bogus")


def test_blocked_book_subfolder_does_not_report_current(
    services: Services,
    tmp_path: Path,
) -> None:
    from ltts.manuscript_store import insert_manuscript

    book = sample()
    protection = services.manuscript_protection
    with services.db.connect() as conn:
        insert_manuscript(conn, book, "saved")
    root = tmp_path / "manuscript-backups"
    root.mkdir()
    blocked = root / f"Manuscript-{book.id}"
    blocked.touch()  # For example, an unrelated file copied by another process.
    protection.sync()
    assert protection.status().manuscripts[0].state == "failed"
    disabled = protection.configure(manuscript_backup.ProtectionSettings(enabled=False))
    assert disabled.manuscripts[0].state == "disabled"
    assert blocked.is_file()
