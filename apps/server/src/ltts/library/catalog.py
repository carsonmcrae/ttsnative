# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: The bundled literary catalog: the public-domain works that ship with the app, and opening one.

Scope: Verify shipped or downloaded EPUBs against the catalog, report space used by installation files,
downloads and retained library originals, and manage downloads and library copies. The same ingestion
pipeline used for uploads reads the EPUB and creates a document linked to its work. Opening a work again
returns its existing document. Explore visibility is saved independently of either copy.
Does NOT belong: HTTP (``router.py``), immersive presets (``presets.py``) or building the catalog
(scripts/library/build_catalog.py).
"""

from __future__ import annotations

import errno
import hashlib
import json
import logging
import shutil
import threading
from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from importlib import resources
from importlib.resources.abc import Traversable
from pathlib import Path
from stat import S_ISREG
from typing import Any, Literal

from pydantic import ConfigDict, Field

from ltts.common import ApiModel, ensure_free_space, new_id, utc_now
from ltts.config import Settings
from ltts.db import Database
from ltts.documents.details import DetailsIn, DocumentDetailsStore
from ltts.documents.repository import DocumentRepository
from ltts.documents.schemas import CHARS_PER_SECOND, DocumentDetail
from ltts.documents.service import DocumentService
from ltts.documents.shelf import Genre, ShelfStore, ShelfUpdate, WorkType
from ltts.errors import ConflictError, InsufficientStorageError, NotFoundError
from ltts.library.book_download import PINNED_BOOK_URL, download_book, verify_book

log = logging.getLogger("ltts.library")
WORK_ID_PATTERN = r"^[a-z0-9][a-z0-9-]{2,79}$"
CHARS_PER_WORD = (
    5.7  # English prose with its spaces: words times this, over CHARS_PER_SECOND, estimates the listening time
)
_PACKAGE = "ltts.library"
_PREFERENCE = "included-books"
_ASSET_FOLDERS = ("works", "covers", "presets")


class Author(ApiModel):
    name: str
    sort_name: str
    born: int | None = None
    died: int | None = None
    wikipedia: str | None = None


class Contributor(ApiModel):
    role: str
    name: str
    died: int | None = None
    note: str | None = None


class Rights(ApiModel):
    model_config = ConfigDict(extra="allow")

    status: Literal["public-domain-us"]
    us_basis: str
    latest_death: int | None = None  # of the people whose work is in the shipped text
    cleared_term_years: Literal[70, 100] | None = None  # the longest life-plus term the text is known to be clear of
    scope: str  # where the text is known to be public domain, as Explore shows it
    caveat: str | None = None  # countries or contributors that keep it unresolved elsewhere
    basis: str
    licence: str
    licence_url: str
    evidence: list[str]
    verified_on: str
    attribution: str
    trademark_note: str


class Featured(ApiModel):
    preset_id: str
    blurb: str


class CatalogWork(ApiModel):
    """One record of catalog.json, as the build writes it (``extra="allow"`` keeps provenance fields we don't read)."""

    model_config = ConfigDict(extra="allow")

    work_id: str = Field(pattern=WORK_ID_PATTERN)
    title: str
    sort_title: str
    authors: list[Author]
    contributors: list[Contributor] = Field(default=[])
    first_published: int
    language: str
    document_type: WorkType
    genres: list[Genre]
    description: str | None = None
    content_notes: list[str] = Field(default=[])
    word_count: int
    chapters: list[dict[str, str]]
    edition: dict[str, Any]
    file: str
    bytes: int
    sha256: str
    text_version: int
    download_url: str | None = Field(default=None, pattern=PINNED_BOOK_URL)
    text_chars: int | None = Field(default=None, gt=0)
    cover: dict[str, Any] | None = None
    cover_note: str | None = None
    rights: Rights
    featured: Featured | None = None
    preset_version: int | None = None


class WorkOut(ApiModel):
    """A bundled work as Explore shows it, with where it stands in this library."""

    work_id: str
    title: str
    sort_title: str
    authors: list[str]
    first_published: int
    document_type: WorkType
    genres: list[Genre]
    description: str | None
    content_notes: list[str]
    word_count: int
    chapter_count: int
    estimated_seconds: float
    has_cover: bool
    cover_note: str | None
    edition_source: str
    edition_source_url: str
    rights_scope: str
    rights_caveat: str | None
    featured: Featured | None
    document_id: str | None  # the document this work became, if it was opened
    hidden: bool
    download_required: bool = False
    downloaded: bool = False
    bundled: bool
    file_bytes: int
    downloaded_bytes: int
    library_bytes: int


class HiddenUpdate(ApiModel):
    hidden: bool


class IncludedBooksChoice(ApiModel):
    enabled: bool


class IncludedBooksStatus(IncludedBooksChoice):
    bundled: bool
    bundled_count: int
    bundled_bytes: int
    downloaded_count: int
    downloaded_bytes: int
    library_count: int
    library_bytes: int


@dataclass(frozen=True, slots=True)
class LibraryCopy:
    document_id: str
    source_bytes: int


@dataclass(frozen=True, slots=True)
class CoverFile:
    data: bytes
    media_type: str


@dataclass(frozen=True, slots=True)
class LibraryStores:
    """What opening a work needs: ingestion, the repository, the details store and the shelf."""

    documents: DocumentService
    repository: DocumentRepository
    details: DocumentDetailsStore
    shelf: ShelfStore


def _package() -> Traversable:
    return resources.files(_PACKAGE)


def load_catalog(package: Traversable | None = None, *, bundled: bool = True) -> tuple[int, list[CatalogWork]]:
    """Read the catalog and verify the assets expected to be present in this distribution."""
    root = package or _package()
    raw = json.loads(root.joinpath("catalog.json").read_text("utf-8"))
    works: list[CatalogWork] = []
    for record in raw["works"]:
        work = CatalogWork.model_validate(record)
        if (bundled and not _intact(root, work.file, work.sha256)) or (
            work.cover is not None and not _intact(root, work.cover["file"], work.cover["sha256"])
        ):
            log.error("bundled work left out: its file does not match the catalog", extra={"work_id": work.work_id})
            continue
        works.append(work)
    return int(raw["catalog_version"]), works


def _intact(root: Traversable, relative: str, sha256: str) -> bool:
    file = root.joinpath(*relative.split("/"))
    return file.is_file() and hashlib.sha256(file.read_bytes()).hexdigest() == sha256


@contextmanager
def _temporary_epub(path: Path, data: bytes) -> Iterator[None]:
    try:
        path.write_bytes(data)
        yield
    except OSError as exc:
        if exc.errno in (errno.ENOSPC, errno.EDQUOT):
            raise InsufficientStorageError("There is not enough free disk space to save this book.") from exc
        raise
    finally:
        path.unlink(missing_ok=True)


class Catalog:
    def __init__(self, settings: Settings, db: Database, stores: LibraryStores, package: Traversable | None = None):
        self._settings = settings
        self._db = db
        self._stores = stores
        self._root = package or _package()
        self._download_dir = settings.resolved_data_dir / "included-books"
        self._lock = threading.Lock()
        self.version, works = load_catalog(self._root, bundled=settings.bundled_books)
        self._works = {work.work_id: work for work in works}

    @property
    def works(self) -> list[CatalogWork]:
        return list(self._works.values())

    def work(self, work_id: str) -> CatalogWork:
        work = self._works.get(work_id)
        if work is None:
            raise NotFoundError("That book isn't part of this library.", code="work_not_found")
        return work

    def enabled(self) -> bool:
        with self._db.connect() as conn:
            row = conn.execute("SELECT value_json FROM preferences WHERE key = ?", (_PREFERENCE,)).fetchone()
        return IncludedBooksChoice.model_validate_json(row[0]).enabled if row else self._settings.bundled_books

    def included_status(self) -> IncludedBooksStatus:
        bundled_sizes = [work.bytes for work in self._works.values()] if self._settings.bundled_books else []
        downloads = [size for work in self._works.values() if (size := self._download_size(work)) is not None]
        library = self._library_copies()
        return IncludedBooksStatus(
            enabled=self.enabled(),
            bundled=self._settings.bundled_books,
            bundled_count=len(bundled_sizes),
            bundled_bytes=sum(bundled_sizes),
            downloaded_count=len(downloads),
            downloaded_bytes=sum(downloads),
            library_count=len(library),
            library_bytes=sum(copy.source_bytes for copy in library.values()),
        )

    def set_enabled(self, body: IncludedBooksChoice) -> IncludedBooksStatus:
        with self._lock, self._db.connect() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO preferences (key, value_json) VALUES (?, ?)",
                (_PREFERENCE, body.model_dump_json()),
            )
        return self.included_status()

    def delete_library_copy(self, document_id: str) -> None:
        """Delete an included document and its cached original under the same lock as opening it."""
        with self._lock:
            with self._db.connect() as conn:
                row = conn.execute(
                    "SELECT work_id FROM bundled_documents WHERE document_id = ?", (document_id,)
                ).fetchone()
            if row is None:
                raise NotFoundError("This document isn't an included book.", code="included_book_not_found")
            work = self._works.get(row["work_id"])
            if work is not None:
                self._remove_download(work)
            self._stores.repository.delete(document_id)

    def remove_downloads(self, work_id: str | None = None) -> IncludedBooksStatus:
        works = (self.work(work_id),) if work_id is not None else self._works.values()
        with self._lock:
            for work in works:
                self._remove_download(work)
        return self.included_status()

    def _remove_download(self, work: CatalogWork) -> None:
        try:
            self._download_path(work).unlink(missing_ok=True)
        except OSError as exc:
            raise ConflictError(
                "Couldn't remove this book's download. Try again in a moment.", code="book_remove_failed"
            ) from exc

    def _download_path(self, work: CatalogWork) -> Path:
        return self._download_dir / f"{work.work_id}.epub"

    def _download_size(self, work: CatalogWork) -> int | None:
        try:
            stat = self._download_path(work).stat()
        except FileNotFoundError:
            return None
        return stat.st_size if S_ISREG(stat.st_mode) else None

    def _library_copies(self) -> dict[str, LibraryCopy]:
        # Older imports can still be read even if they have no original EPUB in document_sources.
        with self._db.connect() as conn:
            rows = conn.execute(
                "SELECT b.work_id, b.document_id, COALESCE(length(s.content), 0) "
                "FROM bundled_documents b LEFT JOIN document_sources s ON s.document_id = b.document_id"
            )
            return {row[0]: LibraryCopy(row[1], row[2]) for row in rows}

    # -- listing ---------------------------------------------------------------
    def list_all(self) -> list[WorkOut]:
        with self._db.connect() as conn:
            hidden = {row["work_id"] for row in conn.execute("SELECT work_id FROM hidden_works")}
        opened = self._library_copies()
        return [self._out(work, opened.get(work.work_id), work.work_id in hidden) for work in self._works.values()]

    def _out(self, work: CatalogWork, copy: LibraryCopy | None, hidden: bool) -> WorkOut:
        download_size = self._download_size(work)
        downloaded = download_size is not None
        bundled = self._settings.bundled_books
        return WorkOut(
            work_id=work.work_id, title=work.title, sort_title=work.sort_title,
            authors=[author.name for author in work.authors], first_published=work.first_published,
            document_type=work.document_type, genres=work.genres, description=work.description,
            content_notes=work.content_notes, word_count=work.word_count, chapter_count=len(work.chapters),
            estimated_seconds=round(work.word_count * CHARS_PER_WORD / CHARS_PER_SECOND),
            has_cover=work.cover is not None, cover_note=work.cover_note,
            edition_source=str(work.edition["source"]), edition_source_url=str(work.edition["source_url"]),
            rights_scope=work.rights.scope, rights_caveat=work.rights.caveat, featured=work.featured,
            document_id=copy.document_id if copy else None, hidden=hidden,
            download_required=not bundled and not downloaded, downloaded=downloaded, bundled=bundled,
            file_bytes=work.bytes, downloaded_bytes=download_size or 0, library_bytes=copy.source_bytes if copy else 0,
        )  # fmt: skip

    def cover(self, work_id: str) -> CoverFile:
        work = self.work(work_id)
        if work.cover is None:
            raise NotFoundError("This book has no cover.", code="cover_not_found")
        return CoverFile(self._root.joinpath(*work.cover["file"].split("/")).read_bytes(), "image/jpeg")

    def credits(self) -> str:
        return self._root.joinpath("CREDITS.md").read_text("utf-8")

    # -- opening ---------------------------------------------------------------
    def document_for(self, work_id: str) -> str | None:
        """The id of the document a work became, if it still exists."""
        with self._db.connect() as conn:
            row = conn.execute("SELECT document_id FROM bundled_documents WHERE work_id = ?", (work_id,)).fetchone()
        return row["document_id"] if row else None

    def open(self, work_id: str, *, refresh_download: bool = False, allow_download: bool = True) -> DocumentDetail:
        """The work as a document in the library: the one that exists, or a new one read from the shipped file."""
        with self._lock:
            return self._open(work_id, refresh_download=refresh_download, allow_download=allow_download)

    def _book_text(self, work: CatalogWork, *, allow_download: bool) -> bytes:
        if self._settings.bundled_books:
            source = self._root.joinpath(*work.file.split("/"))
            data = source.read_bytes() if source.is_file() else b""
            if not verify_book(data, work.bytes, work.sha256):
                raise ConflictError("The installed EPUB doesn't match the catalog.", code="book_checksum")
            return data
        target = self._download_path(work)
        if target.is_file():
            data = target.read_bytes() if target.stat().st_size == work.bytes else b""
            if verify_book(data, work.bytes, work.sha256):
                return data
            self._remove_download(work)
            raise ConflictError("The saved copy doesn't match the catalog. Download it again.", code="book_checksum")
        if not allow_download:
            raise ConflictError("Open this book in Explore to review and approve its download.", code="book_not_local")
        self._download_dir.mkdir(parents=True, exist_ok=True)
        ensure_free_space(self._download_dir, work.bytes, self._settings.min_free_disk_mb)
        data = download_book(work.work_id, work.bytes, work.sha256, url=work.download_url)
        temporary = target.with_name(f"{new_id()}.part")
        with _temporary_epub(temporary, data):
            temporary.replace(target)
        return data

    def _open(self, work_id: str, *, refresh_download: bool, allow_download: bool) -> DocumentDetail:
        work = self.work(work_id)
        existing = self.document_for(work_id)
        if existing is not None and not refresh_download:
            return self._stores.repository.get(existing)
        if not self.enabled():
            raise ConflictError("Turn on Included books in Settings to add this book.", code="books_disabled")
        data = self._book_text(work, allow_download=allow_download)
        if existing is not None:
            return self._stores.repository.get(existing)
        target = self._settings.path("tmp") / f"{new_id()}.upload"
        with _temporary_epub(target, data):
            document = self._stores.documents.ingest_file(
                target, f"{work_id}.epub", len(data), work.sha256, verified_text_chars=work.text_chars
            )
        with self._db.connect() as conn:
            conn.execute(
                "INSERT INTO bundled_documents (document_id, work_id, edition_id, content_sha256, catalog_version, "
                "text_version, added_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (document.id, work_id, str(work.edition["edition_id"]), work.sha256, self.version, work.text_version,
                 utc_now()),
            )  # fmt: skip
        self._decorate(document.id, work)
        return self._stores.repository.get(document.id)

    def _decorate(self, document_id: str, work: CatalogWork) -> None:
        """What the catalog knows about the book becomes the document's details, cover, type and genres."""
        author = ", ".join(a.name for a in work.authors)
        self._stores.details.update(document_id, DetailsIn(author=author, description=work.description))
        if work.cover is not None:
            copy = self._settings.path("tmp") / f"{new_id()}.cover"
            copy.write_bytes(self._root.joinpath(*work.cover["file"].split("/")).read_bytes())
            self._stores.details.set_cover(document_id, copy)
        self._stores.shelf.update(document_id, ShelfUpdate(document_type=work.document_type, genres=work.genres))

    # -- hiding ----------------------------------------------------------------
    def set_hidden(self, work_id: str, hidden: bool) -> WorkOut:
        work = self.work(work_id)
        with self._db.connect() as conn:
            if hidden:
                conn.execute(
                    "INSERT OR IGNORE INTO hidden_works (work_id, hidden_at) VALUES (?, ?)", (work_id, utc_now())
                )
            else:
                conn.execute("DELETE FROM hidden_works WHERE work_id = ?", (work_id,))
        return self._out(work, self._library_copies().get(work_id), hidden)


def shipped_files(root: Traversable | None = None) -> Iterable[Path]:
    """Every file the catalog ships (for tests and the size report)."""
    base = root or _package()
    for folder in _ASSET_FOLDERS:
        assets = base.joinpath(folder)
        if assets.is_dir():
            yield from (Path(str(item)) for item in assets.iterdir() if item.is_file())


def copy_to(destination: Path, root: Traversable | None = None) -> None:
    """A plain-folder copy of the catalog data (tests build a tampered catalog from it)."""
    base = root or _package()
    for name in ("catalog.json", "CREDITS.md"):
        shutil.copyfile(str(base.joinpath(name)), destination / name)
    for folder in _ASSET_FOLDERS:
        assets = base.joinpath(folder)
        if not assets.is_dir():
            continue
        (destination / folder).mkdir(exist_ok=True)
        for item in assets.iterdir():
            shutil.copyfile(str(item), destination / folder / item.name)
