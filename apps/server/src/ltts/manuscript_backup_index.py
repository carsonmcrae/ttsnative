# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Discover, validate and retain portable manuscript backups.

Scope: Filesystem indexing, cached integrity probes and bounded retention.
Does NOT belong: SQLite writes or background worker scheduling.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Iterator
from datetime import date
from functools import lru_cache
from pathlib import Path

from ltts.errors import ConflictError
from ltts.manuscript_backup_archive import EXTENSION, SnapshotManifest, inspect_snapshot, verify_snapshot
from ltts.manuscript_backup_paths import file_stat, safe_subdirectory

ARCHIVE_ID = re.compile(r"[0-9a-f]{32}")
MANUSCRIPT_PREFIX = "Manuscript-"


def manuscript_folder(root: Path, manuscript_id: str) -> Path:
    if ARCHIVE_ID.fullmatch(manuscript_id) is None:
        raise ConflictError("This manuscript has an invalid identifier.", code="manuscript_backup_invalid")
    return root / f"{MANUSCRIPT_PREFIX}{manuscript_id}"


def snapshot_files(folder: Path) -> Iterator[tuple[Path, int]]:
    safe_subdirectory(folder)
    for path in folder.glob(f"*{EXTENSION}"):
        if ARCHIVE_ID.fullmatch(path.name.removesuffix(EXTENSION)):
            info = file_stat(path)
            if info is not None:
                yield path, info.st_size


@lru_cache(maxsize=4000)
def _metadata_cached(path: Path, identity: tuple[int, ...]) -> SnapshotManifest:
    del identity
    return _identified(path, inspect_snapshot(path))


def _identified(path: Path, manifest: SnapshotManifest) -> SnapshotManifest:
    if path.name != f"{manifest.id}{EXTENSION}" or path.parent.name != f"{MANUSCRIPT_PREFIX}{manifest.manuscript_id}":
        raise ConflictError("The backup identifiers do not match.", code="manuscript_backup_invalid")
    return manifest


def _identity(path: Path) -> tuple[int, ...]:
    info = file_stat(path)
    if info is None:
        raise ConflictError("The backup file is unavailable.", code="manuscript_backup_missing")
    return info.st_size, info.st_mtime_ns, info.st_ctime_ns, info.st_ino, info.st_dev


def snapshot_metadata(path: Path) -> SnapshotManifest:
    return _metadata_cached(path, _identity(path))


def indexed_snapshots(folder: Path) -> Iterator[tuple[Path, SnapshotManifest]]:
    for path, _ in snapshot_files(folder):
        try:
            yield path, snapshot_metadata(path)
        except ConflictError:
            continue


@lru_cache(maxsize=256)
def _verified(path: Path, fingerprint: tuple[int, ...], max_text_chars: int) -> SnapshotManifest:
    # A changed stat token causes a fresh validation. Cache only metadata, never chapter prose.
    del fingerprint
    return _identified(path, verify_snapshot(path, max_text_chars))


def known_good_snapshot(path: Path, max_text_chars: int) -> SnapshotManifest | None:
    try:
        return _verified(path, _identity(path), max_text_chars)
    except ConflictError:
        return None


def automatic_retention(ordered: Iterable[tuple[Path, SnapshotManifest]]) -> Iterator[Path]:
    """Keep eight recent automatic snapshots, fourteen day buckets and eight week buckets."""
    days: set[date] = set()
    weeks: set[tuple[int, int]] = set()
    recent = 0
    for path, manifest in ordered:
        if manifest.manual:
            continue
        recent += 1
        day = manifest.backed_up_at.date()
        year, week, _ = day.isocalendar()
        keep_day = day not in days and len(days) < 14
        keep_week = (year, week) not in weeks and len(weeks) < 8
        if keep_day:
            days.add(day)
        if keep_week:
            weeks.add((year, week))
        if recent > 8 and not (keep_day or keep_week):
            yield path
