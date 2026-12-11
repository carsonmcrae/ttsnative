# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Read and re-segment one logical paragraph, retaining stable IDs across split paragraphs.

Scope: Original paragraph identity, hard line breaks, and rendered text for history and export.
Does NOT belong: Moving sentence annotations or committing changes.
"""

from __future__ import annotations

import re
import sqlite3
from dataclasses import dataclass
from itertools import groupby
from typing import cast

from ltts.documents.segmenter import segment_extraction
from ltts.documents.structures import Block, BlockKind, ExtractedSection, Extraction, Indentation, Segment
from ltts.errors import ConflictError, NotFoundError

ORIGINS = """ FROM segments s LEFT JOIN paragraph_origins p
    ON p.document_id=s.document_id AND p.paragraph_idx=s.paragraph_idx """
ROOT = "COALESCE(p.origin_idx,s.paragraph_idx)"


@dataclass(frozen=True)
class Location:
    document: str
    section: int
    root: int


def origin(conn: sqlite3.Connection, document: str, paragraph: int) -> int:
    row = conn.execute(
        "SELECT origin_idx FROM paragraph_origins WHERE document_id=? AND paragraph_idx=?", (document, paragraph)
    ).fetchone()
    return paragraph if row is None else int(row[0])


def text_of(rows: list[sqlite3.Row]) -> str:
    pieces: list[str] = []
    for index, row in enumerate(rows):
        if index:
            prev = rows[index - 1]
            separator = "\n\n" if row["paragraph_idx"] != prev["paragraph_idx"] else " "
            pieces.append("\n" if prev["boundary"] == "line" else separator)
        pieces.append(row["text"])
    return "".join(pieces)


def heading_title(text: str) -> str:
    """Use the first heading paragraph as a title with its internal breaks removed."""
    return " ".join(text.partition("\n\n")[0].split())


@dataclass(frozen=True, slots=True)
class ParagraphText:
    kind: str
    text: str
    indents: tuple[Indentation | None, ...] = ()


def paragraphs(conn: sqlite3.Connection, document: str) -> dict[tuple[int, int], ParagraphText]:
    rows = conn.execute(
        "SELECT s.*, i.indentation, "
        + ROOT
        + " AS root"
        + ORIGINS
        + "LEFT JOIN paragraph_indents i ON i.document_id=s.document_id AND i.paragraph_idx=s.paragraph_idx "
        + "WHERE s.document_id=? ORDER BY s.idx",
        (document,),
    )
    result = {}
    for key, group in groupby(rows, key=lambda row: (row["section_idx"], row["root"])):
        parts = list(group)
        indents = tuple({row["paragraph_idx"]: row["indentation"] for row in parts}.values())
        result[key] = ParagraphText(parts[0]["kind"], text_of(parts), indents)
    return result


def get_rows(conn: sqlite3.Connection, loc: Location) -> list[sqlite3.Row]:
    return conn.execute(
        "SELECT s.*, i.indentation"
        + ORIGINS
        + "LEFT JOIN paragraph_indents i ON i.document_id=s.document_id AND i.paragraph_idx=s.paragraph_idx "
        + "WHERE s.document_id=? AND s.section_idx=? AND "
        + ROOT
        + "=? ORDER BY s.idx",
        (loc.document, loc.section, loc.root),
    ).fetchall()


def paragraph_span(rows: list[sqlite3.Row], paragraph: int) -> tuple[int, str]:
    """The physical paragraph's offset within its original, possibly split, logical paragraph."""
    start = 0
    for key, group in groupby(rows, key=lambda row: row["paragraph_idx"]):
        text = text_of(list(group))
        if key == paragraph:
            return start, text
        start += len(text) + 2
    raise NotFoundError("That paragraph no longer exists.", code="paragraph_missing")


def insertion_point(conn: sqlite3.Connection, loc: Location) -> tuple[int, BlockKind]:
    row = conn.execute(
        "SELECT kind FROM paragraph_edits WHERE document_id=? AND section_idx=? AND paragraph_idx=? LIMIT 1",
        (loc.document, loc.section, loc.root),
    ).fetchone()
    if row is None:
        raise NotFoundError("That paragraph no longer exists.", code="paragraph_missing")
    position = conn.execute(
        "SELECT COUNT(*)"
        + ORIGINS
        + "WHERE s.document_id=? AND (s.section_idx<? OR (s.section_idx=? AND "
        + ROOT
        + "<?))",
        (loc.document, loc.section, loc.section, loc.root),
    ).fetchone()[0]
    return position, cast(BlockKind, row[0])


def _children(conn: sqlite3.Connection, loc: Location, count: int) -> list[int]:
    ids = [loc.root]
    ids.extend(
        row[0]
        for row in conn.execute(
            "SELECT paragraph_idx FROM paragraph_origins WHERE document_id=? AND origin_idx=? ORDER BY paragraph_idx",
            (loc.document, loc.root),
        )
    )
    if len(ids) < count:
        last = conn.execute(
            """SELECT MAX(n) FROM (SELECT MAX(paragraph_idx) AS n FROM segments WHERE document_id=?
               UNION ALL SELECT MAX(paragraph_idx) FROM paragraph_origins WHERE document_id=?
               UNION ALL SELECT MAX(paragraph_idx) FROM paragraph_edits WHERE document_id=?)""",
            (loc.document,) * 3,
        ).fetchone()[0]
        added = list(range(last + 1, last + 1 + count - len(ids)))
        conn.executemany("INSERT INTO paragraph_origins VALUES (?,?,?)", [(loc.document, n, loc.root) for n in added])
        ids.extend(added)
    return ids


def move_section_anchors(conn: sqlite3.Connection, document: str, section: int, old: int, start: int) -> None:
    """Move whole edited paragraphs and their notes with a corrected section boundary."""
    source, destination = (section, section - 1) if start > old else (section - 1, section)
    low, high = sorted((start, old))
    conn.execute(
        "CREATE TEMP TABLE moving_roots AS SELECT DISTINCT "
        + ROOT
        + " AS root"
        + ORIGINS
        + "WHERE s.document_id=? AND s.idx>=? AND s.idx<?",
        (document, low, high),
    )
    # A journal entry and a selected-text offset describe a whole logical paragraph. A boundary
    # cutting that paragraph would change its text without recording a corresponding edit.
    partial = conn.execute(
        """SELECT 1 FROM segments s LEFT JOIN paragraph_origins p
               ON p.document_id=s.document_id AND p.paragraph_idx=s.paragraph_idx
               WHERE s.document_id=? AND (s.idx<? OR s.idx>=?)
               AND COALESCE(p.origin_idx,s.paragraph_idx) IN (SELECT root FROM moving_roots)
               AND COALESCE(p.origin_idx,s.paragraph_idx) IN (
                   SELECT paragraph_idx FROM paragraph_edits WHERE document_id=?
                   UNION SELECT paragraph_idx FROM document_comments WHERE document_id=?) LIMIT 1""",
        (document, low, high, document, document),
    ).fetchone()
    if partial:
        raise ConflictError(
            "Move the section boundary between paragraphs to preserve edits and comments.", code="section_edit_anchor"
        )
    conn.execute(
        """UPDATE paragraph_edits SET section_idx=? WHERE document_id=? AND section_idx=?
                 AND paragraph_idx IN (SELECT root FROM moving_roots)""",
        (destination, document, source),
    )
    conn.execute(
        """UPDATE document_comments SET section_idx=? WHERE document_id=? AND section_idx=?
                 AND paragraph_idx IN (SELECT root FROM moving_roots)""",
        (destination, document, source),
    )


def pieces(conn: sqlite3.Connection, loc: Location, kind: BlockKind, text: str) -> list[Segment]:
    blocks: list[Block] = []
    for paragraph in re.split(r"\n\s*\n", text):
        lines = paragraph.splitlines()
        blocks.extend(Block(kind, line, line_break=n < len(lines) - 1) for n, line in enumerate(lines))
    segments, _ = segment_extraction(Extraction(None, [ExtractedSection("", blocks)]))
    count = segments[-1].paragraph_index + 1 if segments else 0
    ids = _children(conn, loc, count)
    for seg in segments:
        seg.paragraph_index = ids[seg.paragraph_index]
    return segments
