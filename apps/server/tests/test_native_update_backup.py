# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify the native updater's offline backup helper.

Scope: A fresh Complete archive from a disposable library and refusal on a bad verification result.
Does NOT belong: Invoking a real Windows installer or touching the active profile.
"""

from pathlib import Path

import pytest

from ltts import native_update_backup
from ltts.container import Services
from ltts.errors import ConflictError
from ltts.recovery_portable import verify_archive
from ltts.recovery_update_backups import update_backup_record


def test_final_backup_is_fresh_complete_and_tracked(services: Services) -> None:
    root = services.db.path.parent
    first = native_update_backup.create_final_backup(root, "2.5.0", 0)
    second = native_update_backup.create_final_backup(root, "2.5.0", 0)
    assert first != second and first.is_file()
    assert verify_archive(second).scope == "complete"
    record = update_backup_record(second, second.stat())
    assert record is not None and record.source_version == "2.5.0"


def test_final_backup_refuses_failed_verification(services: Services, monkeypatch: pytest.MonkeyPatch) -> None:
    def damaged(_: Path) -> None:
        raise ConflictError("The archive was damaged after writing.")

    monkeypatch.setattr(native_update_backup, "verify_archive", damaged)
    root = services.db.path.parent
    with pytest.raises(ConflictError, match="damaged after writing"):
        native_update_backup.create_final_backup(root, "2.5.0", 0)
    (archive,) = (root / "recovery" / "portable").glob("*.zip")
    assert update_backup_record(archive, archive.stat()) is None


def test_final_backup_refuses_noncomplete_scope(services: Services, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        native_update_backup, "verify_archive", lambda path: verify_archive(path).model_copy(update={"scope": "light"})
    )
    with pytest.raises(ConflictError, match="not Complete"):
        native_update_backup.create_final_backup(services.db.path.parent, "2.5.0", 0)


def test_native_helper_requires_desktop_and_returns_only_archive_id(
    services: Services, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    from ltts.config import Settings

    settings = Settings(data_dir=services.db.path.parent, min_free_disk_mb=0)
    monkeypatch.setattr(native_update_backup, "Settings", lambda: settings)
    with pytest.raises(SystemExit, match="native desktop"):
        native_update_backup.main()
    settings.agent_kind = "desktop"
    with pytest.raises(SystemExit, match="native desktop"):
        native_update_backup.main()
    settings.build_version = "2.5.0"
    native_update_backup.main()
    archive_id = capsys.readouterr().out
    assert len(archive_id) == 32
    assert (
        verify_archive(settings.resolved_data_dir / "recovery" / "portable" / f"{archive_id}.zip").scope == "complete"
    )
