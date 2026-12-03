# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Keep a recoverable external snapshot of the latest committed manuscript.

Scope: Durable reconciliation, retention, status and owner-selected recovery. SQLite revisions are
the durable work queue; the independent snapshots hold their own commit metadata.
Does NOT belong: Draft editing, Library backups or rendering archive members.
"""

from __future__ import annotations

import logging
import sqlite3
import threading
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import datetime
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
    restore_snapshot,
    write_snapshot,
)
from ltts.manuscript_backup_index import (
    ARCHIVE_ID,
    MANUSCRIPT_PREFIX,
    automatic_retention,
    indexed_snapshots,
    known_good_snapshot,
    manuscript_folder,
    snapshot_files,
)
from ltts.manuscript_backup_paths import default_directory, file_stat, safe_directory, safe_subdirectory, show_directory
from ltts.manuscript_backup_picker import can_choose_directory, choose_directory
from ltts.manuscript_history import archived_revision
from ltts.manuscript_models import ChapterId, Manuscript
from ltts.manuscript_recovery_queue import PROTECTION_KEY, queued_revisions, resolve_recovery
from ltts.manuscript_store import current_manuscript, insert_manuscript, manuscript_saved_at

_LOG = logging.getLogger("ltts.manuscript_backup")
_INTERVAL_SECONDS = 10
_COALESCE_SECONDS = 2
_SHUTDOWN_SECONDS = 5  # Leave time for sidecar shutdown before the Windows host's eight-second cutoff.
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
    can_choose_directory: bool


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
    bytes: int | None = None


def snapshot_info(manifest: SnapshotManifest, *, size_bytes: int | None = None) -> SnapshotInfo:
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
        bytes=size_bytes,
    )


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
            self._worker.join(timeout=_SHUTDOWN_SECONDS)
            if self._worker.is_alive():
                _LOG.info("Manuscript protection has pending work and will resume on next launch.")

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
            row = conn.execute("SELECT value_json FROM preferences WHERE key=?", (PROTECTION_KEY,)).fetchone()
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
                    (PROTECTION_KEY, request.model_dump_json()),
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
            sorted(
                indexed_snapshots(folder),
                key=lambda record: (record[1].revision, record[1].backed_up_at, record[1].manual, record[1].id),
                reverse=True,
            )
        )

    def _successful(self, root: Path, book: BookRevision) -> SnapshotManifest | None:
        fallback = None
        for path, manifest in self._newest(manuscript_folder(root, book.id)):
            if fallback is None or book.matches(manifest):
                checked = known_good_snapshot(path, self.settings.max_text_chars)
                if checked is not None:
                    if book.matches(checked):
                        return checked
                    fallback = checked
        return fallback

    def _run_book(self, root: Path, book: BookRevision, *, manual: bool) -> None:
        backup = self._successful(root, book)
        with self.db.connect() as conn:
            conn.execute("BEGIN")
            pending = queued_revisions(conn, book.id)
            current = backup if backup is not None and book.matches(backup) and (not manual or backup.manual) else None
            if current is not None and not pending:
                return
            item, _ = current_manuscript(conn, book.id)
            previous = self._predecessor(conn, item, backup, pending, manual=manual)
        folder = safe_subdirectory(manuscript_folder(root, book.id), create=True)
        protected = {self._publish_earlier(root, folder, item, revision) for revision in pending}
        if previous is not None:
            write_snapshot(folder, previous, manual=False, reserve_mb=self.settings.min_free_disk_mb)
        if current is None:
            current = write_snapshot(folder, item, manual=manual, reserve_mb=self.settings.min_free_disk_mb)
        protected.add(current.id + EXTENSION)
        self._prune(folder, protected)

    def _publish_earlier(self, root: Path, folder: Path, item: Manuscript, revision: int) -> str:
        with self.db.connect() as conn:
            conn.execute("BEGIN")
            saved = self._archived(conn, item, revision)
        protected = ""
        if saved is not None:
            previous = BookRevision(saved.id, saved.title, saved.revision, saved.updated_at)
            backup = self._successful(root, previous)
            if backup is None or not previous.matches(backup):
                backup = write_snapshot(folder, saved, manual=False, reserve_mb=self.settings.min_free_disk_mb)
            protected = backup.id + EXTENSION
        with self.db.connect() as conn:
            conn.execute(BEGIN_IMMEDIATE)
            resolve_recovery(conn, item.id, revision)
        return protected

    def _prune(self, folder: Path, protected: set[str]) -> None:
        records = list(self._newest(folder))
        if next(automatic_retention(records), None) is None:
            return  # No possible pruning. Avoid expanding older archives during routine saves.
        valid = ((path, info) for path, info in records if known_good_snapshot(path, self.settings.max_text_chars))
        for obsolete in automatic_retention(valid):
            if obsolete.name not in protected:
                obsolete.unlink(missing_ok=True)

    @staticmethod
    def _predecessor(
        conn: sqlite3.Connection, item: Manuscript, backup: SnapshotManifest | None, pending: list[int], *, manual: bool
    ) -> Manuscript | None:
        # A burst of saves can include a deletion. Keep the immediate earlier draft even if its
        # commit would otherwise be hidden by coalescing.
        revision = item.revision - 1
        if manual or revision < 1 or revision in pending or (backup is not None and backup.revision == revision):
            return None
        return ManuscriptProtection._archived(conn, item, revision)

    @staticmethod
    def _archived(conn: sqlite3.Connection, item: Manuscript, revision: int) -> Manuscript | None:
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
            return ProtectionStatus(
                enabled=config.enabled,
                directory=directory,
                error=error,
                manuscripts=statuses,
                can_choose_directory=can_choose_directory(),
            )
        except (OSError, ConflictError):
            return ProtectionStatus(
                enabled=config.enabled,
                directory=directory,
                error=_UNAVAILABLE,
                can_choose_directory=can_choose_directory(),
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

    def choose_directory(self) -> str | None:
        candidate = choose_directory()
        if candidate is None:
            return None
        try:
            return str(safe_directory(Path(candidate), self.settings))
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
        for folder in root.glob(f"{MANUSCRIPT_PREFIX}*"):
            manuscript_id = folder.name.removeprefix(MANUSCRIPT_PREFIX)
            if ARCHIVE_ID.fullmatch(manuscript_id) is None:
                continue
            for path, size_bytes in snapshot_files(folder):
                valid = known_good_snapshot(path, self.settings.max_text_chars)
                if valid is not None:
                    items.append(snapshot_info(valid, size_bytes=size_bytes))
                else:
                    items.append(
                        SnapshotInfo(
                            id=f"{manuscript_id}-{path.name.removesuffix(EXTENSION)}",
                            manuscript_id=manuscript_id,
                            title="Unavailable manuscript backup",
                            author="",
                            bytes=size_bytes,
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
        folder = safe_subdirectory(manuscript_folder(root, manuscript_id))
        # Both components are fixed-width IDs; never treat the supplied identifier as a path.
        if ARCHIVE_ID.fullmatch(archive_id) is None:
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
