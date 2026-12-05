# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Keep original automatic cleanup recoverable when a reader corrects a sentence.

Scope: Journal the affected paragraph's cleanup rows, drop stale replacements on changed text and
restore recorded cleanup only when that whole paragraph returns to its exact previous reading text.
Does NOT belong: User voice assignments, manual skips or changing a sentence's displayed text.
"""

import json
import sqlite3

from ltts.documents.edit_blocks import Location

_MANAGED = "(kind IN ('cleanup','footnotes','citations','pdf_page_edge') OR (kind='skip' AND value!='manual'))"


def capture(conn: sqlite3.Connection, loc: Location, start: int, end: int) -> str:
    rows = conn.execute(
        "SELECT segment_idx,kind,value FROM segment_annotations WHERE document_id=? "  # noqa: S608 - constant predicate
        "AND segment_idx>=? AND segment_idx<? AND " + _MANAGED,
        (loc.document, start, end),
    )
    return json.dumps([(index - start, kind, value) for index, kind, value in rows])


def discard_stale(conn: sqlite3.Connection, document: str, start: int, end: int) -> None:
    conn.execute(
        "DELETE FROM segment_annotations WHERE document_id=? AND segment_idx>=? AND segment_idx<? "  # noqa: S608
        "AND segment_idx NOT IN (SELECT old FROM moved_anchor WHERE exact) AND " + _MANAGED,
        (document, start, end),
    )


def recover(conn: sqlite3.Connection, loc: Location, start: int, text: str) -> None:
    row = conn.execute(
        """SELECT cleanup_before FROM paragraph_edits WHERE document_id=? AND section_idx=?
                       AND paragraph_idx=? AND before_text=? AND before_text<>after_text
                       ORDER BY version DESC LIMIT 1""",
        (loc.document, loc.section, loc.root, text),
    ).fetchone()
    if row:
        conn.executemany(
            "INSERT OR IGNORE INTO segment_annotations VALUES (?,?,?,?)",
            [(loc.document, start + offset, kind, value) for offset, kind, value in json.loads(row[0])],
        )
