# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Measure local storage for the host application.

Scope: Account for file and database bytes, paginate inventory and remove explicitly selected owned exports.
Does NOT belong: Cache eviction or generic filesystem access.
"""

from __future__ import annotations

import hashlib
import os
import re
import shutil
import sqlite3
import threading
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal

from ltts.common import ApiModel
from ltts.config import Settings
from ltts.db import Database
from ltts.errors import ConflictError
from ltts.exports.assemble import safe_filename
from ltts.modelstore.store import load_manifest
from ltts.storage_files import files_under, regular
from ltts.synthesis.cache import CleanupResult

type Category = Literal[
    "originals",
    "reading_text",
    "edits",
    "audio",
    "exports",
    "temporary",
    "models",
    "engines",
    "recordings",
    "voices",
    "books",
    "media",
    "backups",
    "other",
]
CATEGORIES: tuple[Category, ...] = (
    "originals",
    "reading_text",
    "edits",
    "audio",
    "exports",
    "temporary",
    "models",
    "engines",
    "recordings",
    "voices",
    "books",
    "media",
    "backups",
    "other",
)


class StorageItem(ApiModel):
    id: str
    name: str
    bytes: int
    touched: str | None
    removable: bool = False
    bundled_work_id: str | None = None


class StorageCategory(ApiModel):
    category: Category
    bytes: int
    count: int


class StorageOverview(ApiModel):
    data_dir: str
    free_bytes: int
    cache_limit_bytes: int
    recommended_bytes: int
    categories: list[StorageCategory]
    unreadable: int


class StoragePage(ApiModel):
    items: list[StorageItem]
    total: int


@dataclass
class Snapshot:
    items: dict[Category, dict[str, StorageItem]] = field(default_factory=lambda: {key: {} for key in CATEGORIES})
    files: dict[str, Path] = field(default_factory=dict)
    unreadable: int = 0

    def add(
        self, category: Category, key: str, name: str, size: int, touched: str | None, path: Path | None = None
    ) -> None:
        group = self.items[category]
        if key in group:
            item = group[key]
            item.bytes += size
            if touched and (not item.touched or touched > item.touched):
                item.touched = touched
        else:
            group[key] = StorageItem(id=key, name=name, bytes=size, touched=touched, removable=path is not None)
        if path is not None:
            self.files[key] = path


def _temporary(parts: tuple[str, ...], title: str) -> bool:
    if len(parts) == 3:
        base = safe_filename(title)
        return parts[2] in {f"{base}.partial.m4b", f"{base}.ffmeta"}
    return len(parts) == 4 and parts[2] == "parts" and bool(re.fullmatch(r"\.[a-f0-9]{32}\.tmp", parts[3]))


def _category(parts: tuple[str, ...]) -> Category:
    if parts[0] == "voices":
        recording = parts[1:2] == ("sessions",) or "takes" in parts or parts[-1] == "reference.wav"
        return "recordings" if recording else "voices"
    if parts[0] == "included-books" and parts[-1].endswith(".epub"):
        return "books"
    if parts[:2] == ("recovery", "portable") and len(parts) == 3 and re.fullmatch(r"[a-f0-9]{32}\.zip", parts[2]):
        return "backups"
    return "media" if parts[:2] == ("media", "imports") else "other"


def _file_id(parts: tuple[str, ...], info: os.stat_result) -> str:
    fingerprint = ("/".join(parts), info.st_size, info.st_mtime_ns, info.st_dev, info.st_ino)
    return hashlib.sha256(repr(fingerprint).encode()).hexdigest()


def _export_item(parts: tuple[str, ...], path: Path, job: sqlite3.Row) -> tuple[Category, bool, str]:
    completed = job[1] == "succeeded" and parts[2:] == (job[2],)
    category: Category = "exports" if completed else "temporary"
    removable = completed or (job[1] not in {"running", "queued"} and _temporary(parts, job[3] or "audio"))
    return category, removable, f"{job[3] or 'Export'} / {path.name}"


def _add_file(
    snap: Snapshot,
    parts: tuple[str, ...],
    path: Path,
    info: os.stat_result,
    job: sqlite3.Row | None,
    last_used: str | None,
) -> None:
    touched = _stamp(info.st_mtime)
    name = "/".join(parts)
    removable = False
    category = _category(parts)
    if parts[:2] == ("cache", "audio") and last_used and parts[2:] == (path.stem[:2], path.stem + ".wav"):
        category, touched, name = "audio", last_used, path.name
    elif job:
        category, removable, name = _export_item(parts, path, job)
    if category == "other":
        group = parts[0] if len(parts) > 1 else "Other files"
        snap.add(category, group, group, info.st_size, touched)
    else:
        snap.add(category, _file_id(parts, info), name, info.st_size, touched, path if removable else None)


class StorageInventory:
    """Share a short-lived scan across paged details and concurrent UI requests."""

    def __init__(self, settings: Settings, db: Database):
        self.settings = settings
        self.db = db
        self.root = settings.resolved_data_dir
        self._lock = threading.Lock()
        self._snapshot = Snapshot()
        self._expires = 0.0

    def invalidate(self) -> None:
        with self._lock:
            self._expires = 0

    def snapshot(self) -> Snapshot:
        with self._lock:
            if time.monotonic() >= self._expires:
                self._snapshot = self._scan()
                self._expires = time.monotonic() + 10
            return self._snapshot

    def _asset_roots(self) -> list[tuple[Path, Category, Path]]:
        groups: list[tuple[Path, Category, Path]] = []
        for category, configured, default, owned in (
            ("models", self.settings.models_dir, "models", load_manifest()[0].keys()),
            ("engines", self.settings.engines_dir, "engines", ("chatterbox",)),
        ):
            folder = configured or self.root / default
            roots = (folder,) if folder.parent == self.root else tuple(folder / name for name in owned)
            for scan in roots:
                groups.append((scan, "models" if category == "models" else "engines", folder))
        bundled = self.settings.bundled_models_dir
        if bundled is not None and bundled != (self.settings.models_dir or self.root / "models"):
            groups.extend((bundled / name, "models", bundled) for name in load_manifest()[0])
        return groups

    def _measure_assets(self, snap: Snapshot, groups: list[tuple[Path, Category, Path]], errors: list[Path]) -> None:
        bundled = self.settings.bundled_models_dir
        for scan, kind, folder in groups:
            for path, info in files_under(scan, set(), errors):
                name = path.relative_to(folder).parts[0]
                label = f"{name} (included with the app)" if folder == bundled else name
                snap.add(kind, label, label, info.st_size, _stamp(info.st_mtime))

    def _scan(self) -> Snapshot:
        snap = Snapshot()
        with self.db.connect() as conn:
            conn.execute("BEGIN")
            for row in conn.execute(
                "SELECT d.id, d.title, length(s.content), COALESCE(d.last_opened_at,d.created_at), b.work_id "
                "FROM document_sources s JOIN documents d ON s.document_id=d.id "
                "LEFT JOIN bundled_documents b ON b.document_id=d.id"
            ):
                snap.add("originals", *row[:4])
                snap.items["originals"][row[0]].bundled_work_id = row[4]
            for row in conn.execute(
                "SELECT d.id, d.title, SUM(length(CAST(s.text AS BLOB))), COALESCE(d.last_opened_at,d.created_at) "
                "FROM segments s JOIN documents d ON s.document_id=d.id GROUP BY s.document_id"
            ):
                snap.add("reading_text", *row)
            for row in conn.execute(
                "SELECT d.id, d.title, SUM(length(CAST(e.before_text AS BLOB))+length(CAST(e.after_text AS BLOB))), "
                "MAX(e.created_at) FROM paragraph_edits e JOIN documents d ON d.id=e.document_id GROUP BY d.id"
            ):
                snap.add("edits", *row)
            jobs = {
                row[0]: row
                for row in conn.execute(
                    "SELECT id, status, json_extract(result_json,'$.filename'), json_extract(payload_json,'$.title') "
                    "FROM jobs WHERE kind='export'"
                )
            }
            used = dict(conn.execute("SELECT key, last_used_at FROM audio_cache"))
        groups = self._asset_roots()
        errors: list[Path] = []
        self._measure_assets(snap, groups, errors)
        db_size = 0
        for path, info in files_under(self.root, {p for p, _, _ in groups}, errors):
            parts = path.relative_to(self.root).parts
            if parts[0] in {"ltts.sqlite3", "ltts.sqlite3-wal", "ltts.sqlite3-shm"}:
                db_size += info.st_size
                continue
            job = jobs.get(parts[1]) if len(parts) > 1 and parts[0] == "exports" else None
            _add_file(snap, parts, path, info, job, used.get(path.stem))
        payload = sum(item.bytes for key in ("originals", "reading_text", "edits") for item in snap.items[key].values())
        snap.add(
            "other", "database", "Library data, indexes, journal and reusable space", max(0, db_size - payload), None
        )
        snap.unreadable = len(errors)
        return snap

    def overview(self, limit: int, recommended: int) -> StorageOverview:
        snap = self.snapshot()
        return StorageOverview(
            data_dir=str(self.root),
            free_bytes=shutil.disk_usage(self.root).free,
            cache_limit_bytes=limit,
            recommended_bytes=recommended,
            unreadable=snap.unreadable,
            categories=[
                StorageCategory(category=k, bytes=sum(i.bytes for i in v.values()), count=len(v))
                for k, v in snap.items.items()
            ],
        )

    def page(self, category: Category, sort: Literal["size", "recent"], offset: int, limit: int) -> StoragePage:
        items = self.snapshot().items[category].values()
        ordered = sorted(
            items, key=lambda item: (item.bytes if sort == "size" else item.touched or "", item.id), reverse=True
        )
        return StoragePage(total=len(ordered), items=ordered[offset : offset + limit])

    def remove(self, category: Literal["exports", "temporary"], item_id: str) -> CleanupResult:
        snap = self.snapshot()
        item = snap.items[category].get(item_id)
        path = snap.files.get(item_id)
        if not item or not item.removable or not path:
            raise ConflictError("This item has changed. Refresh Storage and review it again.", code="storage_changed")
        parts = path.relative_to(self.root).parts
        result = CleanupResult()
        try:
            with self.db.connect() as conn:
                conn.execute("BEGIN IMMEDIATE")
                row = conn.execute(
                    "SELECT status, json_extract(result_json,'$.filename'), json_extract(payload_json,'$.title') "
                    "FROM jobs WHERE kind='export' AND id=?",
                    (parts[1],),
                ).fetchone()
                if (
                    not row
                    or row[0] in {"running", "queued"}
                    or conn.execute(
                        "SELECT 1 FROM jobs WHERE kind='audiobookshelf' AND status IN ('running','queued') "
                        "AND json_extract(payload_json,'$.exportId')=?",
                        (parts[1],),
                    ).fetchone()
                ):
                    result.active_entries = 1
                    return result
                expected = (
                    (row[0] == "succeeded" and parts[2:] == (row[1],))
                    if category == "exports"
                    else _temporary(parts, row[2] or "audio")
                )
                info = regular(path, self.root)
                if not expected or info is None or _file_id(parts, info) != item_id:
                    raise ConflictError("This item has changed. Review its current details.", code="storage_changed")
                path.unlink()
                result.removed_entries = 1
                result.recovered_bytes = info.st_size if info.st_nlink == 1 else 0
                if category == "exports":
                    conn.execute("DELETE FROM jobs WHERE id=?", (parts[1],))
        except OSError:
            result.failed_entries = 1
        finally:
            self.invalidate()
        return result


def _stamp(seconds: float) -> str:
    return datetime.fromtimestamp(seconds, UTC).isoformat()
