# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Manage personal comments and retain their exact text anchors when paragraphs change.

Scope: Chapter, page, paragraph and selected-text notes, explicit local search consent, creation
and modification time, and visible detachment when an edit changes a selected range.
Does NOT belong: Narration text, audiobook metadata or sentence styling.
"""

from __future__ import annotations

import sqlite3
from typing import cast

from ltts.common import new_id, utc_now
from ltts.db import Database
from ltts.documents.edit_blocks import Location, get_rows, origin, paragraph_span
from ltts.documents.edit_models import CommentIn, CommentOut, CommentText
from ltts.errors import ConflictError, NotFoundError


def changes(before: str, after: str) -> tuple[int, int]:
    """Count unchanged prefix and suffix, never counting the same character twice."""
    size = min(len(before), len(after))
    left = right = 0
    while left < size and before[left] == after[left]:
        left += 1
    while right < size - left and before[-1 - right] == after[-1 - right]:
        right += 1
    return left, right


def move_comments(conn: sqlite3.Connection, loc: Location, before: str, after: str) -> None:
    prefix, suffix = changes(before, after)
    for row in conn.execute(
        "SELECT * FROM document_comments WHERE document_id=? AND section_idx=? AND paragraph_idx=? AND detached=0",
        (loc.document, loc.section, loc.root),
    ).fetchall():
        quote, start = row["quote"], row["quote_offset"]
        if quote:
            stop = start + len(quote)
        else:
            # A whole-paragraph note covers its physical paragraph, which can be one of
            # several pieces of the same original paragraph after a split.
            stop = before.find("\n\n", start)
            stop = len(before) if stop < 0 else stop
        detached = not after
        if stop > prefix:
            if start >= len(before) - suffix:
                start += len(after) - len(before)
            elif quote:
                detached = True
            else:
                # Keep a paragraph note through a correction inside that paragraph only.
                # A deleted or merged passage has no unique surviving target.
                revised_end = stop + len(after) - len(before)
                detached = not (
                    start <= prefix
                    and stop >= len(before) - suffix
                    and revised_end > start
                    and "\n\n" not in after[start:revised_end]
                )
        conn.execute("UPDATE document_comments SET quote_offset=?, detached=? WHERE id=?", (start, detached, row["id"]))


def _offset(text: str, body: CommentIn) -> int:
    if not body.quote:
        return 0
    start = body.quote_offset
    if start is None and text.count(body.quote) == 1:
        start = text.index(body.quote)
    if start is None or not text.startswith(body.quote, start):
        raise ConflictError("Select the passage again to place this comment precisely.", code="comment_anchor")
    return start


def _checked_note(body: CommentText) -> str:
    note = body.body.strip()
    if not note:
        raise ConflictError("Write a comment before saving.", code="comment_empty")
    return note


def create(db: Database, document: str, body: CommentIn) -> CommentOut:
    note, comment_id = _checked_note(body), new_id()
    with db.connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        root = origin(conn, document, body.paragraph_index) if body.paragraph_index is not None else None
        start = 0
        if root is None:
            valid = (
                not body.quote
                and conn.execute(
                    "SELECT 1 FROM segments WHERE document_id=? AND section_idx=? LIMIT 1",
                    (document, body.section_index),
                ).fetchone()
            )
        else:
            rows = get_rows(conn, Location(document, body.section_index, root))
            assert body.paragraph_index is not None  # noqa: S101 - root is only set for a paragraph anchor
            base, passage = paragraph_span(rows, body.paragraph_index)
            valid = True
            start = base + _offset(passage, body)
        if not valid:
            raise ConflictError("Choose an existing passage or section for the comment.", code="comment_anchor")
        conn.execute(
            """INSERT INTO document_comments
               (id,document_id,section_idx,paragraph_idx,quote,quote_offset,body,searchable,created_at)
               VALUES (?,?,?,?,?,?,?,?,?)""",
            (comment_id, document, body.section_index, root, body.quote, start, note, body.searchable, utc_now()),
        )
        return _comment(conn, _one(conn, document, comment_id))


def _one(conn: sqlite3.Connection, document: str, comment: str) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM document_comments WHERE id=? AND document_id=?", (comment, document)).fetchone()
    if row is None:
        raise NotFoundError("That comment no longer exists.", code="comment_missing")
    return cast(sqlite3.Row, row)


def _segment(conn: sqlite3.Connection, row: sqlite3.Row) -> int | None:
    if row["detached"]:
        return None
    if row["paragraph_idx"] is None:
        first = conn.execute(
            "SELECT MIN(idx) FROM segments WHERE document_id=? AND section_idx=?",
            (row["document_id"], row["section_idx"]),
        ).fetchone()[0]
        return None if first is None else int(first)
    rows = get_rows(conn, Location(row["document_id"], row["section_idx"], row["paragraph_idx"]))
    offset = row["quote_offset"]
    for index, segment in enumerate(rows):
        if offset < len(segment["text"]):
            return int(segment["idx"])
        offset -= len(segment["text"]) + 1
        if index + 1 < len(rows) and rows[index + 1]["paragraph_idx"] != segment["paragraph_idx"]:
            offset -= 1
    return None


def _comment(conn: sqlite3.Connection, row: sqlite3.Row) -> CommentOut:
    segment = _segment(conn, row)
    return CommentOut(
        id=row["id"],
        body=row["body"],
        searchable=row["searchable"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
        section_index=row["section_idx"],
        paragraph_index=row["paragraph_idx"],
        quote=row["quote"],
        quote_offset=row["quote_offset"],
        segment_index=segment,
        detached=segment is None,
    )


def list_for(db: Database, document: str) -> list[CommentOut]:
    with db.connect() as conn:
        conn.execute("BEGIN")
        return [
            _comment(conn, row)
            for row in conn.execute(
                "SELECT * FROM document_comments WHERE document_id=? ORDER BY created_at,id", (document,)
            )
        ]


def update(db: Database, document: str, comment: str, body: CommentText) -> CommentOut:
    with db.connect() as conn:
        conn.execute(
            "UPDATE document_comments SET body=?, searchable=COALESCE(?,searchable), updated_at=? "
            "WHERE id=? AND document_id=?",
            (
                _checked_note(body),
                body.searchable if "searchable" in body.model_fields_set else None,
                utc_now(),
                comment,
                document,
            ),
        )
        return _comment(conn, _one(conn, document, comment))


def delete(db: Database, document: str, comment: str) -> None:
    with db.connect() as conn:
        _one(conn, document, comment)
        conn.execute("DELETE FROM document_comments WHERE document_id=? AND id=?", (document, comment))
