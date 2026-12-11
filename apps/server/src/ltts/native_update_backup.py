# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Create the final Complete backup for a native installer attempt.

Scope: Offline invocation from the desktop shell after the backend has drained and stopped.
Does NOT belong: HTTP admission, installer execution, or restoring an active library.
"""

from __future__ import annotations

import sys
from pathlib import Path
from uuid import uuid4

from ltts.config import Settings
from ltts.errors import ConflictError
from ltts.recovery_portable import create_archive, verify_archive
from ltts.recovery_portable_router import _rotate_update_backups
from ltts.recovery_router import _inside
from ltts.recovery_update_backups import record_update_backup


def create_final_backup(data: Path, source_version: str, reserve_mb: int) -> Path:
    root = _inside(_inside(data, "recovery"), "portable")
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    path = _inside(root, f"{uuid4().hex}.zip")
    create_archive(data, path, "complete", reserve_mb)
    manifest = verify_archive(path)
    if manifest.scope != "complete":
        raise ConflictError("The final backup is not Complete.", code="backup_incomplete")
    record_update_backup(path, path.stat(), source_version, manifest.created_at)
    _rotate_update_backups(path)
    return path


def main() -> None:
    settings = Settings()
    if settings.agent_kind != "desktop" or settings.build_version is None:
        raise SystemExit("Run the final backup from the native desktop shell.")
    path = create_final_backup(settings.resolved_data_dir, settings.build_version, settings.min_free_disk_mb)
    sys.stdout.write(path.stem)


if __name__ == "__main__":
    main()
