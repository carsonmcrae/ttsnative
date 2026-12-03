# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Keep a recoverable external snapshot of the latest committed manuscript.

Scope: Durable reconciliation, retention, status and owner-selected recovery. SQLite revisions are
the durable work queue; the independent snapshots hold their own commit metadata.
Does NOT belong: Draft editing, Library backups or rendering archive members.
"""

from __future__ import annotations

import logging
import re
import sqlite3
import threading
from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from datetime import date, datetime
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import ConfigDict, Field

from ltts.common import ApiModel, new_id
from ltts.config import Settings
from ltts.db import BEGIN_IMMEDIATE, Database
from ltts.errors import AppError, ConflictError, NotFoundError
from ltts.manuscript_backup_archive import (
    EXTENSION,
    SnapshotManifest,
    inspect_snapshot,
    restore_snapshot,
    verify_snapshot,
    write_snapshot,
)
from ltts.manuscript_backup_paths import default_directory, file_stat, safe_directory, safe_subdirectory, show_directory
from ltts.manuscript_history import archived_revision
from ltts.manuscript_models import ChapterId, Manuscript
from ltts.manuscript_store import current_manuscript, insert_manuscript, manuscript_saved_at

_LOG = logging.getLogger("ltts.manuscript_backup")
_KEY = "manuscript-protection"
_ID = re.compile(r"[0-9a-f]{32}")
_PREFIX = "Manuscript-"
_INTERVAL_SECONDS = 10
_COALESCE_SECONDS = 2
_UNAVAILABLE = "The backup folder is unavailable. Reconnect the drive or check the folder’s permissions."
State = Literal["pending", "current", "failed", "disabled"]


class ProtectionSettings(ApiModel):
    model_config = ConfigDict(extra="forbid")

    enabled: bool = True
    directory: str | None = Field(default=None, min_length=1, max_length=4096)


class ManualBackup(ApiModel):
    model_config = ConfigDict(extra="forbid")

    manuscript_id: ChapterId | None = None


class BookProtection(ApiModel):
    id: str
    title: str
    revision: int
    backup_revision: int | None
    last_successful_at: datetime | None
    state: State


class ProtectionStatus(ApiModel):
    enabled: bool
    directory: str | None
    error: str | None
    manuscripts: list[BookProtection]


class SnapshotInfo(ApiModel):
    id: str
    manuscript_id: str
    title: str
    author: str
    revision: int | None = None
    saved_at: str | None = None
    backed_up_at: datetime | None = None
    chapter_count: int | None = None
    word_count: int | None = None
    manual: bool = False
    compatible: bool = False


def snapshot_info(manifest: SnapshotManifest) -> SnapshotInfo:
    return SnapshotInfo(
        id=f"{manifest.manuscript_id}-{manifest.id}",
        manuscript_id=manifest.manuscript_id,
        title=manifest.title,
        author=manifest.author,
        revision=manifest.revision,
        saved_at=manifest.saved_at,
        backed_up_at=manifest.backed_up_at,
        chapter_count=len(manifest.chapters),
        word_count=manifest.word_count,
        manual=manifest.manual,
        compatible=True,
    )


def _folder(root: Path, manuscript_id: str) -> Path:
    if _ID.fullmatch(manuscript_id) is None:
        raise ConflictError("This manuscript has an invalid identifier.", code="manuscript_backup_invalid")
    return root / f"{_PREFIX}{manuscript_id}"


def _snapshots(folder: Path) -> Iterator[Path]:
    safe_subdirectory(folder)
    for path in folder.glob(f"*{EXTENSION}"):
        if _ID.fullmatch(path.name.removesuffix(EXTENSION)) and file_stat(path) is not None:
            yield path


@lru_cache(maxsize=4000)
def _metadata_cached(path: Path, identity: tuple[int, ...]) -> SnapshotManifest:
    del identity
    manifest = inspect_snapshot(path)
    if path.name != f"{manifest.id}{EXTENSION}" or path.parent.name != f"{_PREFIX}{manifest.manuscript_id}":
        raise ConflictError("The backup identifiers do not match.", code="manuscript_backup_invalid")
    return manifest


def _identity(path: Path) -> tuple[int, ...]:
    info = file_stat(path)
    if info is None:
        raise ConflictError("The backup file is unavailable.", code="manuscript_backup_missing")
    return info.st_size, info.st_mtime_ns, info.st_ctime_ns, info.st_ino, info.st_dev


def _metadata(path: Path) -> SnapshotManifest:
    return _metadata_cached(path, _identity(path))


def _indexed(folder: Path) -> Iterator[tuple[Path, SnapshotManifest]]:
    for path in _snapshots(folder):
        try:
            yield path, _metadata(path)
        except ConflictError:
            continue


@lru_cache(maxsize=256)
def _verified(path: Path, fingerprint: tuple[int, ...], max_text_chars: int) -> SnapshotManifest:
    # A changed stat token causes a fresh validation. Cache only metadata, never chapter prose.
    del fingerprint
    return verify_snapshot(path, max_text_chars)


def _known_good(path: Path, max_text_chars: int) -> SnapshotManifest | None:
    try:
        return _verified(path, _identity(path), max_text_chars)
    except ConflictError:
        return None


def _automatic_retention(ordered: Iterable[tuple[Path, SnapshotManifest]]) -> Iterator[Path]:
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


@dataclass(frozen=True)
class BookRevision:
    id: str
    title: str
    revision: int
    updated_at: str

    def matches(self, backup: SnapshotManifest) -> bool:
        return (self.revision, self.updated_at, self.title) == (backup.revision, backup.saved_at, backup.title)


class ManuscriptProtection:
    def __init__(self, settings: Settings, db: Database):
        self.settings = settings
        self.db = db
        self._writer = threading.Lock()
        self._state = threading.Lock()
        self._stop = threading.Event()
        self._wake = threading.Event()
        self._worker: threading.Thread | None = None
        self._errors: dict[tuple[Path, str], str] = {}
        self._root_error: tuple[str | None, str] | None = None

    def start(self) -> None:
        if self.settings.env == "test":
            return
        self._stop.clear()
        self._worker = threading.Thread(target=self._run, name="manuscript-protection", daemon=True)
        self._worker.start()

    def close(self) -> None:
        self._stop.set()
        self._wake.set()
        if self._worker is not None:
            self._worker.join(timeout=1)

    def saved(self) -> None:
        """Wake the worker after commit. The database remains the source of pending revisions."""
        self._wake.set()

    def _run(self) -> None:
        while not self._stop.is_set():
            self._sync_at_lifecycle_boundary()
            notified = self._wake.wait(_INTERVAL_SECONDS)
            self._wake.clear()
            if notified:
                self._stop.wait(_COALESCE_SECONDS)
        self._sync_at_lifecycle_boundary()

    def _sync_at_lifecycle_boundary(self) -> None:
        try:
            self.sync()
        except sqlite3.Error:
            _LOG.warning("Manuscript protection could not read the saved drafts.")

    def _configuration(self) -> ProtectionSettings:
        with self.db.connect() as conn:
            row = conn.execute("SELECT value_json FROM preferences WHERE key=?", (_KEY,)).fetchone()
        return ProtectionSettings.model_validate_json(row[0]) if row else ProtectionSettings()

    def _path(self, config: ProtectionSettings) -> Path:
        return Path(config.directory) if config.directory is not None else default_directory(self.settings)

    def _root(self, config: ProtectionSettings, *, create: bool = False) -> Path:
        return safe_directory(self._path(config), self.settings, create=create)

    def configure(self, request: ProtectionSettings) -> ProtectionStatus:
        with self._writer:
            previous = self._configuration()
            if "directory" not in request.model_fields_set:
                request = request.model_copy(update={"directory": previous.directory})
            try:
                if request.enabled or request.directory != previous.directory:
                    self._root(request, create=True)
            except OSError as exc:
                raise ConflictError(_UNAVAILABLE, code="manuscript_backup_unavailable") from exc
            with self.db.connect() as conn:
                conn.execute(
                    "INSERT OR REPLACE INTO preferences (key,value_json) VALUES (?,?)",
                    (_KEY, request.model_dump_json()),
                )
            with self._state:
                self._errors.clear()
                self._root_error = None
        self._wake.set()
        return self.status()

    def _books(self, manuscript_id: str | None = None) -> list[BookRevision]:
        query = "SELECT id,title,revision,updated_at FROM manuscripts"
        with self.db.connect() as conn:
            if manuscript_id is None:
                return [BookRevision(**dict(row)) for row in conn.execute(query + " ORDER BY updated_at DESC,id")]
            row = conn.execute(query + " WHERE id=?", (manuscript_id,)).fetchone()
        if row is None:
            raise NotFoundError("That manuscript no longer exists.", code="manuscript_missing")
        return [BookRevision(**dict(row))]

    def _newest(self, folder: Path) -> Iterator[tuple[Path, SnapshotManifest]]:
        return iter(
            sorted(_indexed(folder), key=lambda record: (record[1].backed_up_at, record[1].manual), reverse=True)
        )

    def _successful(self, root: Path, book: BookRevision) -> SnapshotManifest | None:
        fallback = None
        for path, manifest in self._newest(_folder(root, book.id)):
            if fallback is None or book.matches(manifest):
                checked = _known_good(path, self.settings.max_text_chars)
                if checked is not None:
                    if book.matches(checked):
                        return checked
                    fallback = checked
        return fallback

    def _run_book(self, root: Path, book: BookRevision, *, manual: bool) -> None:
        backup = self._successful(root, book)
        if backup and book.matches(backup) and (not manual or backup.manual):
            return
        with self.db.connect() as conn:
            conn.execute("BEGIN")
            item, _ = current_manuscript(conn, book.id)
            predecessor = self._predecessor(conn, item, backup, manual=manual)
        folder = safe_subdirectory(_folder(root, book.id), create=True)
        if predecessor is not None:
            write_snapshot(folder, predecessor, manual=False, reserve_mb=self.settings.min_free_disk_mb)
        published = write_snapshot(folder, item, manual=manual, reserve_mb=self.settings.min_free_disk_mb)
        for obsolete in _automatic_retention(self._newest(folder)):
            if obsolete.name != f"{published.id}{EXTENSION}":
                obsolete.unlink(missing_ok=True)

    @staticmethod
    def _predecessor(
        conn: sqlite3.Connection, item: Manuscript, backup: SnapshotManifest | None, *, manual: bool
    ) -> Manuscript | None:
        # A burst of saves can include a deletion. Keep the immediate earlier draft even if its
        # commit would otherwise be hidden by coalescing.
        revision = item.revision - 1
        if manual or revision < 1 or (backup is not None and backup.revision == revision):
            return None
        try:
            return archived_revision(conn, item, revision)
        except NotFoundError:
            return None  # A legacy or imported manuscript may have no local history.

    def sync(self, manuscript_id: str | None = None, *, manual: bool = False) -> None:
        """Back up one or more committed drafts. Rechecking revisions on the next pass handles concurrent saves."""
        with self._writer:
            config = self._configuration()
            if not config.enabled and not manual:
                return
            try:
                self._sync_books(config, self._books(manuscript_id), manual=manual)
            except (OSError, ConflictError) as exc:
                with self._state:
                    self._root_error = (config.directory, _UNAVAILABLE)
                if manual:
                    raise ConflictError(_UNAVAILABLE, code="manuscript_backup_unavailable") from exc
            else:
                with self._state:
                    self._root_error = None

    def _sync_books(self, config: ProtectionSettings, books: list[BookRevision], *, manual: bool) -> None:
        root = self._root(config, create=True)
        for book in books:
            try:
                self._run_book(root, book, manual=manual)
            except NotFoundError:
                continue  # The committed book was removed after the scan.
            except (OSError, AppError) as exc:
                message = exc.message if isinstance(exc, AppError) else _UNAVAILABLE
                with self._state:
                    self._errors[root, book.id] = message
            else:
                with self._state:
                    self._errors.pop((root, book.id), None)

    def status(self) -> ProtectionStatus:
        config = self._configuration()
        books = self._books()
        directory = config.directory
        try:
            path = self._path(config)
            directory = str(path)
            root = safe_directory(path, self.settings)
            with self._state:
                errors = self._errors.copy()
                problem = self._root_error
            root_error = problem[1] if problem is not None and problem[0] == config.directory else None
            statuses = [
                self._book_status(root, book, config.enabled, errors.get((root, book.id), root_error)) for book in books
            ]
            error = root_error or next((errors[root, book.id] for book in books if (root, book.id) in errors), None)
            return ProtectionStatus(enabled=config.enabled, directory=directory, error=error, manuscripts=statuses)
        except (OSError, ConflictError):
            return ProtectionStatus(
                enabled=config.enabled,
                directory=directory,
                error=_UNAVAILABLE,
                manuscripts=[
                    self._status_item(book, None, "failed" if config.enabled else "disabled") for book in books
                ],
            )

    def _book_status(self, root: Path, book: BookRevision, enabled: bool, error: str | None) -> BookProtection:
        try:
            backup = self._successful(root, book)
        except (OSError, ConflictError):
            return self._status_item(book, None, "failed" if enabled else "disabled")
        state: State = "pending"
        if backup is not None and book.matches(backup):
            state = "current"
        elif not enabled:
            state = "disabled"
        elif error:
            state = "failed"
        return self._status_item(book, backup, state)

    @staticmethod
    def _status_item(book: BookRevision, backup: SnapshotManifest | None, state: State) -> BookProtection:
        return BookProtection(
            id=book.id,
            title=book.title,
            revision=book.revision,
            state=state,
            backup_revision=backup.revision if backup else None,
            last_successful_at=backup.backed_up_at if backup else None,
        )

    def open_directory(self) -> None:
        try:
            show_directory(self._root(self._configuration(), create=True))
        except OSError as exc:
            raise ConflictError(_UNAVAILABLE, code="manuscript_backup_unavailable") from exc

    def snapshots(self) -> list[SnapshotInfo]:
        try:
            return self._snapshot_list()
        except OSError as exc:
            raise ConflictError(_UNAVAILABLE, code="manuscript_backup_unavailable") from exc

    def _snapshot_list(self) -> list[SnapshotInfo]:
        root = self._root(self._configuration())
        items = []
        for folder in root.glob(f"{_PREFIX}*"):
            manuscript_id = folder.name.removeprefix(_PREFIX)
            if _ID.fullmatch(manuscript_id) is None:
                continue
            for path in _snapshots(folder):
                try:
                    items.append(snapshot_info(_metadata(path)))
                except ConflictError:
                    items.append(
                        SnapshotInfo(
                            id=f"{manuscript_id}-{path.name.removesuffix(EXTENSION)}",
                            manuscript_id=manuscript_id,
                            title="Unavailable manuscript backup",
                            author="",
                        )
                    )
        return sorted(items, key=lambda item: item.backed_up_at.isoformat() if item.backed_up_at else "", reverse=True)

    def read(self, snapshot_id: str) -> Manuscript:
        try:
            return self._read(snapshot_id)
        except OSError as exc:
            raise ConflictError(_UNAVAILABLE, code="manuscript_backup_unavailable") from exc

    def _read(self, snapshot_id: str) -> Manuscript:
        manuscript_id, _, archive_id = snapshot_id.partition("-")
        root = self._root(self._configuration())
        folder = safe_subdirectory(_folder(root, manuscript_id))
        # Both components are fixed-width IDs; never treat the supplied identifier as a path.
        if _ID.fullmatch(archive_id) is None:
            raise NotFoundError("That manuscript backup is unavailable.", code="manuscript_backup_missing")
        path = folder / f"{archive_id}{EXTENSION}"
        if file_stat(path) is None:
            raise NotFoundError("That manuscript backup is unavailable.", code="manuscript_backup_missing")
        manifest, item = self.read_upload(path)
        if manifest.manuscript_id != manuscript_id or manifest.id != archive_id:
            raise ConflictError("The backup identifiers do not match.", code="manuscript_backup_invalid")
        return item

    def read_upload(self, path: Path) -> tuple[SnapshotManifest, Manuscript]:
        return restore_snapshot(path, self.settings.max_text_chars)

    def recover(self, item: Manuscript) -> Manuscript:
        with self.db.connect() as conn:
            conn.execute(BEGIN_IMMEDIATE)
            if conn.execute("SELECT 1 FROM manuscripts WHERE id=?", (item.id,)).fetchone():
                item = item.model_copy(
                    update={
                        "id": new_id(),
                        "title": f"{item.title[:168]} (recovered)",
                        "revision": 1,
                        "updated_at": manuscript_saved_at(),
                    }
                )
            insert_manuscript(conn, item, "restored")
        self.saved()
        return item
