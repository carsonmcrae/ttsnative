# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Record recent prepared document downloads on this computer.

Scope: Bounded history metadata and live library titles for the Exports page.
Does NOT belong: File retention, document rendering or audiobook queue state.
"""

from __future__ import annotations

import logging
import sqlite3
from datetime import UTC, datetime
from threading import Lock
from typing import Literal
from unicodedata import category

from pydantic import TypeAdapter, ValidationError

from ltts.common import ApiModel, new_id
from ltts.db import Database
from ltts.documents.originals import source_extension

DocumentExportFormat = Literal["original", "txt", "markdown", "html", "docx"]
_KEY = "exports/document-history"
_LIMIT = 100
_LOG = logging.getLogger(__name__)
_WRITE_LOCK = Lock()


class DocumentExportRecord(ApiModel):
    id: str
    document_id: str
    format: DocumentExportFormat
    created_at: datetime


class DocumentExportEntry(DocumentExportRecord):
    title: str
    file_name: str


_RECORDS = TypeAdapter(list[DocumentExportRecord])


def record_document_export(db: Database, document_id: str, fmt: DocumentExportFormat) -> None:
    try:
        # Keep downloads in this process from competing for SQLite's busy timeout.
        # The transaction also protects the ledger against writers in other processes.
        with _WRITE_LOCK, db.connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute("SELECT value_json FROM preferences WHERE key=?", (_KEY,)).fetchone()
            previous = [] if row is None else _RECORDS.validate_json(row[0])
            record = DocumentExportRecord(
                id=new_id(), document_id=document_id, format=fmt, created_at=datetime.now(UTC)
            )
            records = [record, *previous[: _LIMIT - 1]]
            conn.execute(
                "INSERT OR REPLACE INTO preferences VALUES (?, ?)",
                (_KEY, _RECORDS.dump_json(records, by_alias=True).decode()),
            )
    except (sqlite3.Error, ValidationError) as exc:
        # An unavailable history must never prevent giving the user their prepared file.
        _LOG.warning("Could not record a prepared document export (%s).", type(exc).__name__)


def _filename(record: DocumentExportRecord, title: str, file_type: str) -> str:
    # Same title suggestion as the reader's Save file action.
    name = "".join(char for char in title if char in " -" or category(char)[0] in "LN").strip()[:100]
    extensions = {"original": source_extension(file_type), "markdown": "md"}
    extension = extensions.get(record.format, record.format)
    return f"{name or 'Document'}.{extension}"


def document_downloads(db: Database) -> list[DocumentExportEntry]:
    """Look up current names for live documents, so deleting one hides all of its history."""
    results = []
    with db.connect() as conn:
        for row in conn.execute(
            "SELECT e.value,d.title,d.file_type FROM preferences p JOIN json_each(p.value_json) e "
            "JOIN documents d ON d.id = json_extract(e.value, '$.documentId') WHERE p.key=? ORDER BY e.key",
            (_KEY,),
        ):
            record = DocumentExportRecord.model_validate_json(row[0])
            results.append(
                DocumentExportEntry(**record.model_dump(), title=row[1], file_name=_filename(record, *row[1:]))
            )
    return results
