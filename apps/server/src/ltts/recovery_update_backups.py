# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Identify locally created pre-update copies without changing the portable ZIP format.

Scope: Write, read, and validate locally tracked archive metadata against file identity.
Does NOT belong: Backup creation, restore, installer admission, or rotation policy enforcement.
"""

from __future__ import annotations

import os
import re
import stat
from collections.abc import Iterator
from contextlib import suppress
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Literal

from pydantic import AwareDatetime, ConfigDict, Field

from ltts.common import ApiModel
from ltts.errors import ConflictError
from ltts.recovery_router import _inside

_RECORD_NAME = re.compile(r"^\.pre-update-([0-9a-f]{32})\.json$")
_RECORD_BYTES = 4096
AUTOMATIC_BACKUPS_TO_KEEP = 3


class UpdateBackupRecord(ApiModel):
    model_config = ConfigDict(extra="forbid")
    format: Literal[1]
    source_version: str = Field(min_length=1, max_length=120)
    created_at: AwareDatetime
    archive_identity: tuple[int, int, int, int]


def _identity(info: os.stat_result) -> tuple[int, int, int, int]:
    return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns


def _record_path(archive: Path) -> Path:
    return _inside(archive.parent, f".pre-update-{archive.stem}.json")


def record_update_backup(archive: Path, info: os.stat_result, source_version: str, created_at: AwareDatetime) -> None:
    record = UpdateBackupRecord(
        format=1, source_version=source_version, created_at=created_at, archive_identity=_identity(info)
    )
    path = _record_path(archive)
    with TemporaryDirectory(dir=path.parent, prefix=".recording-pre-update-") as workspace:
        staging = Path(workspace) / "record.json"
        with staging.open("xb") as stream:
            stream.write(record.model_dump_json().encode())
            stream.flush()
            os.fsync(stream.fileno())
        staging.replace(path)


def update_backup_record(archive: Path, info: os.stat_result) -> UpdateBackupRecord | None:
    """A missing, malformed or stale record grants no permission to rotate the ZIP."""
    try:
        path = _record_path(archive)
        entry = path.stat()
        if stat.S_ISREG(entry.st_mode) and entry.st_size <= _RECORD_BYTES and stat.S_ISREG(info.st_mode):
            record = UpdateBackupRecord.model_validate_json(path.read_bytes())
            if record.archive_identity == _identity(info):
                return record
    except (ConflictError, OSError, ValueError):
        pass
    return None


def tracked_update_backups(root: Path) -> Iterator[tuple[Path, UpdateBackupRecord]]:
    for entry in root.glob(".pre-update-*.json"):
        match = _RECORD_NAME.fullmatch(entry.name)
        if match:
            with suppress(ConflictError, OSError):
                archive = _inside(root, f"{match[1]}.zip")
                record = update_backup_record(archive, archive.stat())
                if record:
                    yield archive, record


def forget_update_backup(archive: Path) -> None:
    # If sidecar cleanup fails, the missing ZIP makes the leftover record inert.
    with suppress(ConflictError, OSError):
        _record_path(archive).unlink(missing_ok=True)
