# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Read and insert the shared manuscript model.

Scope: SQLite manuscript serialization and validation inside a caller's transaction.
Does NOT belong: Owning a transaction, accepting requests or writing external snapshots.
"""

from __future__ import annotations

import json
import sqlite3
from datetime import UTC, datetime
from typing import cast

from pydantic import TypeAdapter

from ltts.errors import ConflictError, NotFoundError
from ltts.manuscript_models import Manuscript, ManuscriptChapter, RevisionReason, count_manuscript_words

_CHAPTERS = TypeAdapter(list[ManuscriptChapter])
_TABLE_LIMIT = 100


def manuscript_saved_at() -> str:
    # Independently edited copies can share book and revision IDs. Preserve subsecond precision.
    return datetime.now(UTC).isoformat(timespec="microseconds")


def chapter_data(chapters: list[ManuscriptChapter]) -> str:
    return json.dumps([chapter.model_dump() for chapter in chapters], ensure_ascii=False)


def current_manuscript(conn: sqlite3.Connection, manuscript_id: str) -> tuple[Manuscript, RevisionReason]:
    row = conn.execute("SELECT * FROM manuscripts WHERE id=?", (manuscript_id,)).fetchone()
    if row is None:
        raise NotFoundError("That manuscript no longer exists.", code="manuscript_missing")
    chapters = _CHAPTERS.validate_json(row["chapters"])
    data = dict(row)
    reason = cast(RevisionReason, data.pop("revision_reason"))
    if data["word_count"] is None:
        data["word_count"] = count_manuscript_words(chapters)
    return Manuscript.model_validate({**data, "chapters": chapters, "chapter_count": len(chapters)}), reason


def insert_manuscript(conn: sqlite3.Connection, item: Manuscript, reason: RevisionReason) -> None:
    if conn.execute("SELECT COUNT(*) FROM manuscripts").fetchone()[0] >= _TABLE_LIMIT:
        raise ConflictError("Your writing desk already has 100 manuscripts.", code="manuscript_limit")
    conn.execute(
        "INSERT INTO manuscripts "
        "(id,title,author,revision,updated_at,chapters,created_at,created_at_inferred,word_count,revision_reason) "
        "VALUES (?,?,?,?,?,?,?,?,?,?)",
        (
            item.id,
            item.title,
            item.author,
            item.revision,
            item.updated_at,
            chapter_data(item.chapters),
            item.created_at,
            item.created_at_inferred,
            item.word_count,
            reason,
        ),
    )
