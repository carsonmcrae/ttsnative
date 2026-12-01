# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Preserve exact source bytes in the import transaction and stream them on download.

Scope: Bounded copies from uploads, a shared OS-deleted temporary source for PDF review batches,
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
from typing import BinaryIO, cast
from weakref import finalize

from ltts.db import Database
from ltts.errors import NotFoundError

CHUNK = 256 * 1024


def source_extension(file_type: str) -> str:
    return "txt" if file_type == "paste" else file_type


class PreviewFile:
    """A bounded copy of one PDF shared by its outstanding previews. The OS cleans up on exit."""

    def __init__(self, path: Path):
        self.size = path.stat().st_size
        self.handle = tempfile.TemporaryFile(dir=path.parent)  # noqa: SIM115 - shared across PDF review requests
        finalize(self, self.handle.close)
        try:
            with path.open("rb") as source:
                shutil.copyfileobj(source, self.handle, CHUNK)
        except BaseException:
            self.handle.close()
            raise


type Source = Path | bytes | PreviewFile


def save_source(conn: sqlite3.Connection, document_id: str, source: Source, formatting: str) -> None:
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
    with stream as reader:
        row = conn.execute(
            "INSERT INTO document_sources VALUES (?, zeroblob(?), ?)", (document_id, size, formatting)
        ).lastrowid
        with conn.blobopen("document_sources", "content", cast(int, row)) as blob:
            shutil.copyfileobj(reader, blob, CHUNK)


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
