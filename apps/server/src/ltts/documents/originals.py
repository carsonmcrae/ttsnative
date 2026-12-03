# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Preserve exact source bytes in the import transaction and stream them on download.

Scope: Bounded copies from uploads, OS-deleted temporary sources for document reviews,
immutable SQLite BLOB storage, and streaming of a consistent snapshot.
Does NOT belong: Text reconstruction for documents imported by older versions.
"""

from __future__ import annotations

import io
import shutil
import sqlite3
import tempfile
from collections.abc import Iterator
from contextlib import AbstractContextManager, nullcontext
from pathlib import Path
from typing import BinaryIO, NamedTuple, cast
from weakref import finalize

from ltts.db import Database
from ltts.documents.structures import DocumentType
from ltts.errors import DocumentExtractionError, InsufficientStorageError, NotFoundError, UnsupportedDocumentError

CHUNK = 256 * 1024


def display_filename(filename: str, max_chars: int) -> str:
    """Use a printable, bounded base name as the document's upload label."""
    base = filename.replace("\\", "/").rsplit("/", 1)[-1]
    cleaned = "".join(ch for ch in base if ch.isprintable()).strip()
    return cleaned[:max_chars] or "document"


def source_extension(file_type: str) -> str:
    return "txt" if file_type == "paste" else file_type


class PreviewFile:
    """A bounded copy of one upload held by its previews. The OS cleans up on exit."""

    def __init__(self, path: Path):
        self.size = path.stat().st_size
        self.handle = tempfile.TemporaryFile(dir=path.parent)  # noqa: SIM115 - shared across review requests
        finalize(self, self.handle.close)
        try:
            with path.open("rb") as source:
                shutil.copyfileobj(source, self.handle, CHUNK)
        except BaseException:
            self.handle.close()
            raise


type Source = Path | bytes | PreviewFile


def save_source(
    conn: sqlite3.Connection, document_id: str, source: Source, formatting: str, edited_markdown: str | None = None
) -> None:
    stream: AbstractContextManager[BinaryIO]
    if isinstance(source, PreviewFile):
        size = source.size
        source.handle.seek(0)
        stream = nullcontext(cast(BinaryIO, source.handle))
    elif isinstance(source, Path):
        size = source.stat().st_size
        stream = source.open("rb")
    else:
        size, stream = len(source), io.BytesIO(source)
    try:
        with stream as reader:
            row = conn.execute(
                "INSERT INTO document_sources (document_id, content, formatting, edited_markdown) "
                "VALUES (?, zeroblob(?), ?, ?)",
                (document_id, size, formatting, edited_markdown),
            ).lastrowid
            with conn.blobopen("document_sources", "content", cast(int, row)) as blob:
                shutil.copyfileobj(reader, blob, CHUNK)
    except sqlite3.Error as error:
        if getattr(error, "sqlite_errorcode", None) == sqlite3.SQLITE_TOOBIG:
            raise DocumentExtractionError(
                "The library could not store an original this large. Split it into smaller files and try again.",
                code="original_storage_limit",
            ) from error
        if getattr(error, "sqlite_errorcode", None) == sqlite3.SQLITE_FULL:
            raise InsufficientStorageError(
                "The disk filled while saving the original. Free up space and try again."
            ) from error
        raise


class StoredMarkdown(NamedTuple):
    filename: str | None
    size: int
    sha256: str
    content: bytes
    edited: str | None


def markdown_source(db: Database, document_id: str, max_bytes: int) -> StoredMarkdown:
    """Read a bounded snapshot of the original bytes and the most recent saved Markdown."""
    with db.connect() as conn:
        row = conn.execute(
            """
            SELECT d.file_type, d.filename, d.source_sha256, length(s.content) AS size,
                   CASE WHEN length(s.content) <= :max_bytes THEN s.content END AS content, s.edited_markdown
            FROM documents d LEFT JOIN document_sources s ON s.document_id = d.id WHERE d.id = :id
            """,
            {"id": document_id, "max_bytes": max_bytes},
        ).fetchone()
    if row is None:
        raise NotFoundError("That document no longer exists.", code="document_not_found")
    if row["file_type"] != DocumentType.MARKDOWN:
        raise UnsupportedDocumentError(
            "Only Markdown documents have editable Markdown source.", code="markdown_required"
        )
    if row["size"] is None:
        raise NotFoundError("This older import has no retained Markdown file.", code="source_missing")
    if row["content"] is None:
        raise DocumentExtractionError(
            "This original is too large for Markdown source editing.", code="markdown_review_limit"
        )
    return StoredMarkdown(row["filename"], row["size"], row["source_sha256"], row["content"], row["edited_markdown"])


class SourceReader:
    def __init__(self, conn: sqlite3.Connection, blob: sqlite3.Blob):
        self.conn = conn
        self.blob = blob
        self.size = len(blob)

    def read(self) -> Iterator[bytes]:
        while value := self.blob.read(CHUNK):
            yield value

    def close(self) -> None:
        self.blob.close()
        self.conn.close()


def source_chunks(db: Database, document_id: str) -> SourceReader:
    """FastAPI schedules synchronous response iterations on its thread pool, one at a time."""
    conn = sqlite3.connect(db.path, check_same_thread=False)
    try:
        conn.execute("BEGIN")
        row = conn.execute("SELECT rowid FROM document_sources WHERE document_id=?", (document_id,)).fetchone()
        if row is None:
            raise NotFoundError(
                "This import has no retained source file. Export its reading text.", code="source_missing"
            )
        return SourceReader(conn, conn.blobopen("document_sources", "content", row[0], readonly=True))
    except BaseException:
        conn.close()
        raise
