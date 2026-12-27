# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Store and validate exact omissions from the spoken text of a document.

Scope: UTF-16 browser-selection offsets, canonical character ranges, section revisions, and
transactional writes. Ranges are stored in Python character offsets as sentence annotations.
Does NOT belong: Speech preparation or moving anchors during a text revision.
"""

from __future__ import annotations

import hashlib
import json
import sqlite3
from itertools import groupby
from typing import Annotated

from pydantic import Field

from ltts.common import ApiModel
from ltts.db import Database
from ltts.documents.narration_exclusions import Ranges, exclude, has_speech
from ltts.errors import ConflictError, NotFoundError

KIND = "ignore_ranges"
Offset = Annotated[int, Field(ge=0)]
_SELECT = """
SELECT a.segment_idx,a.kind,a.value,CASE WHEN a.kind='ignore_ranges' THEN s.text END AS text
FROM segment_annotations a JOIN segments s ON s.document_id=a.document_id AND s.idx=a.segment_idx
WHERE a.document_id=? AND a.kind IN ('ignore_ranges','skip')
"""


class IgnoredRange(ApiModel):
    index: Offset
    start: Offset
    end: Offset


class IgnoreSelection(IgnoredRange):
    expected_text: str = Field(max_length=4000)


class IgnoredTextUpdate(ApiModel):
    section_index: Offset
    expected_revision: str = Field(pattern=r"^[a-f0-9]{64}$")
    ignored: bool
    ranges: list[IgnoreSelection] = Field(min_length=1, max_length=256)


class IgnoredTextOut(ApiModel):
    ranges: list[IgnoredRange]
    revision: str


def decode_ranges(value: str) -> Ranges:
    return tuple((start, end) for start, end in json.loads(value))


def ranges_cover_speech(text: str, ranges: Ranges) -> bool:
    return bool(ranges) and not has_speech(exclude(text, ranges))


def union(ranges: Ranges) -> Ranges:
    merged: list[tuple[int, int]] = []
    for start, end in sorted(ranges):
        if merged and start <= merged[-1][1]:
            left, right = merged[-1]
            merged[-1] = (left, max(right, end))
        else:
            merged.append((start, end))
    return tuple(merged)


def _subtract(ranges: Ranges, start: int, end: int) -> Ranges:
    return tuple(
        (left, right) for a, b in ranges for left, right in ((a, min(b, start)), (max(a, end), b)) if left < right
    )


def _browser_offset(text: str, index: int) -> int:
    return len(text[:index].encode("utf-16-le")) // 2


def _selection_range(text: str, selection: IgnoreSelection) -> tuple[int, int]:
    raw = text.encode("utf-16-le")
    if not 0 <= selection.start < selection.end <= len(raw) // 2:
        raise ConflictError("Select some text in the current sentence and try again.", code="invalid_ignore_range")
    try:
        start = len(raw[: 2 * selection.start].decode("utf-16-le"))
        end = len(raw[: 2 * selection.end].decode("utf-16-le"))
    except UnicodeDecodeError:
        raise ConflictError("Select the whole Unicode character and try again.", code="invalid_ignore_range") from None
    return start, end


def write_ranges(conn: sqlite3.Connection, document: str, index: int, ranges: Ranges) -> None:
    if ranges:
        conn.execute(
            """INSERT INTO segment_annotations (document_id,segment_idx,kind,value) VALUES (?,?,'ignore_ranges',?)
               ON CONFLICT(document_id,segment_idx,kind) DO UPDATE SET value=excluded.value""",
            (document, index, json.dumps(ranges, separators=(",", ":"))),
        )
    else:
        conn.execute(
            "DELETE FROM segment_annotations WHERE document_id=? AND segment_idx=? AND kind='ignore_ranges'",
            (document, index),
        )


def _read_section(conn: sqlite3.Connection, document: str, section: int) -> IgnoredTextOut:
    bounds = conn.execute("SELECT sections_json FROM documents WHERE id=?", (document,)).fetchone()
    if bounds is None or section >= len(json.loads(bounds[0])):
        raise NotFoundError("That reading section no longer exists.", code="section_not_found")
    version = conn.execute("SELECT MAX(version) FROM paragraph_edits WHERE document_id=?", (document,)).fetchone()[0]
    rows = conn.execute(_SELECT + " AND s.section_idx=? ORDER BY a.segment_idx,a.kind", (document, section)).fetchall()
    revision = hashlib.sha256(
        json.dumps([document, section, version, [tuple(row) for row in rows]]).encode()
    ).hexdigest()
    ranges = [
        IgnoredRange(index=index, start=_browser_offset(text, start), end=_browser_offset(text, end))
        for index, kind, value, text in rows
        if kind == KIND
        for start, end in decode_ranges(value)
    ]
    return IgnoredTextOut(ranges=ranges, revision=revision)


def _apply_sentence(
    conn: sqlite3.Connection, document: str, body: IgnoredTextUpdate, index: int, selections: list[IgnoreSelection]
) -> None:
    row = conn.execute(
        """SELECT s.text, a.value FROM segments s LEFT JOIN segment_annotations a
           ON a.document_id=s.document_id AND a.segment_idx=s.idx AND a.kind='ignore_ranges'
           WHERE s.document_id=? AND s.idx=? AND s.section_idx=?""",
        (document, index, body.section_index),
    ).fetchone()
    if row is None or any(item.expected_text != row["text"] for item in selections):
        raise ConflictError("The selected sentence changed. Select it again.", code="stale_ignore_selection")
    text = row["text"]
    requested = union(tuple(_selection_range(text, item) for item in selections))
    current = decode_ranges(row["value"]) if row["value"] is not None else ()
    full = requested == ((0, len(text)),)
    if body.ignored and full:
        # An explicit choice stays ignored when the book's automatic cleanup is turned off.
        conn.execute(
            """INSERT INTO segment_annotations VALUES (?,?,'skip','manual')
               ON CONFLICT(document_id,segment_idx,kind) DO UPDATE SET value='manual'""",
            (document, index),
        )
        return
    if body.ignored:
        write_ranges(conn, document, index, union(current + requested))
        return
    if full:
        conn.execute(
            "DELETE FROM segment_annotations WHERE document_id=? AND segment_idx=? AND kind='skip' AND value='manual'",
            (document, index),
        )
    for start, end in requested:
        current = _subtract(current, start, end)
    write_ranges(conn, document, index, current)


def require_idle_export(conn: sqlite3.Connection, document: str) -> None:
    if conn.execute(
        """SELECT 1 FROM jobs WHERE kind='export' AND status IN ('queued','running')
           AND json_extract(payload_json,'$.documentId')=?""",
        (document,),
    ).fetchone():
        raise ConflictError("Pause this book's active export before changing what it reads.", code="edit_during_export")


def restore_empty_sentence(conn: sqlite3.Connection, document: str, index: int) -> None:
    """Let the existing whole-sentence restore also restore an effectively empty sentence."""
    row = conn.execute(_SELECT + " AND a.segment_idx=? AND a.kind='ignore_ranges'", (document, index)).fetchone()
    if row is not None and ranges_cover_speech(row["text"], decode_ranges(row["value"])):
        require_idle_export(conn, document)
        write_ranges(conn, document, index, ())


class IgnoredTextStore:
    def __init__(self, db: Database):
        self._db = db

    def section(self, document_id: str, section_index: int) -> IgnoredTextOut:
        with self._db.connect() as conn:
            conn.execute("BEGIN")
            return _read_section(conn, document_id, section_index)

    def update(self, document_id: str, body: IgnoredTextUpdate) -> IgnoredTextOut:
        with self._db.connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            current = _read_section(conn, document_id, body.section_index)
            if current.revision != body.expected_revision:
                raise ConflictError(
                    "The narration selection changed. Review the section and try again.", code="stale_ignore_selection"
                )
            require_idle_export(conn, document_id)
            by_index = sorted(body.ranges, key=lambda selection: selection.index)
            for index, selections in groupby(by_index, key=lambda selection: selection.index):
                _apply_sentence(conn, document_id, body, index, list(selections))
            return _read_section(conn, document_id, body.section_index)

    def for_segment(self, document_id: str, index: int, text: str, *, manual_skip: bool = False) -> Ranges:
        with self._db.connect() as conn:
            row = conn.execute(
                """SELECT a.kind,a.value FROM segment_annotations a
                   JOIN segments s ON s.document_id=a.document_id AND s.idx=a.segment_idx
                   WHERE a.document_id=? AND a.segment_idx=? AND s.text=?
                     AND (a.kind='ignore_ranges' OR (? AND a.kind='skip' AND a.value='manual'))
                   ORDER BY a.kind='skip' DESC LIMIT 1""",
                (document_id, index, text, manual_skip),
            ).fetchone()
        ranges: Ranges = ()
        if row is not None:
            ranges = ((0, len(text)),) if row["kind"] == "skip" else decode_ranges(row["value"])
        return ranges

    def export_snapshot(self, document_id: str) -> tuple[dict[int, Ranges], set[int]]:
        """Read explicit and derived skips with their actual exclusions from one SQLite snapshot."""
        exclusions: dict[int, Ranges] = {}
        skips: set[int] = set()
        with self._db.connect() as conn:
            for index, kind, value, text in conn.execute(_SELECT, (document_id,)):
                if kind == "skip":
                    skips.add(index)
                else:
                    ranges = decode_ranges(value)
                    exclusions[index] = ranges
                    if ranges_cover_speech(text, ranges):
                        skips.add(index)
        return exclusions, skips
