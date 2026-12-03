# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Move existing reading references with the exact sentences they identify.

Scope: Shift trailing indexes without key collisions, preserve exact anchors, reject ambiguous
bookmark, voice and sound moves. Reading progress may resume at the revised paragraph's start.
Does NOT belong: Commentary text, speech synthesis or writing edit history.
"""

import json
import sqlite3
from collections import Counter

from ltts.documents.comments import changes
from ltts.documents.edit_cleanup import discard_stale
from ltts.documents.ignored_text import write_ranges
from ltts.documents.ignored_text_edits import move_ignored_ranges
from ltts.documents.structures import Segment
from ltts.errors import ConflictError

REFERENCES = (
    ("bookmarks", "segment_idx"),
    ("segment_annotations", "segment_idx"),
    ("sound_effects", "segment_idx"),
    ("sound_effects", "until_idx"),
    ("progress", "segment_idx"),
)


def _shift(conn: sqlite3.Connection, document: str, table: str, column: str, end: int, delta: int) -> None:
    if delta:
        where = " WHERE document_id=? AND "
        field = f"UPDATE {table} SET {column}="  # noqa: S608 - fixed schema identifiers
        conn.execute(field + f"-{column}-1" + where + f"{column}>=?", (document, end))
        conn.execute(field + f"-{column}-1+?" + where + f"{column}<0", (delta, document))


def remap(conn: sqlite3.Connection, document: str, start: int, old: list[sqlite3.Row], new: list[Segment]) -> None:
    end, delta = start + len(old), len(new) - len(old)
    old_counts, new_counts = Counter(r["text"] for r in old), Counter(s.text for s in new)
    positions = {seg.text: start + i for i, seg in enumerate(new)}
    mapping = {
        r["idx"]: (positions[r["text"]], True) for r in old if old_counts[r["text"]] == new_counts[r["text"]] == 1
    }
    if len(old) == len(new):
        for row, seg in zip(old, new, strict=True):
            # A correction within one sentence can keep its manual voice or bookmark when the
            # correspondence is unique and most of that sentence is literally unchanged.
            left, right = changes(row["text"], seg.text)
            if (
                row["idx"] not in mapping
                and old_counts[row["text"]] == new_counts[seg.text] == 1
                and old_counts[seg.text] == new_counts[row["text"]] == 0
                and left + right >= max(5, 0.75 * max(len(row["text"]), len(seg.text)))
            ):
                mapping[row["idx"]] = (start + seg.index, False)
    ignored = move_ignored_ranges(conn, document, start, old, new, mapping)
    # Temporary indexes below the largest possible negative index used by _shift; all existing
    # indexes are nonnegative when a transaction begins. Restore held anchors only after shifting.
    conn.execute("CREATE TEMP TABLE IF NOT EXISTS moved_anchor (old INTEGER PRIMARY KEY, new INTEGER, exact INTEGER)")
    conn.execute("DELETE FROM moved_anchor")
    conn.executemany("INSERT INTO moved_anchor VALUES (?,?,?)", [(old_id, *pair) for old_id, pair in mapping.items()])
    _move_preset_locators(conn, document, end, start, delta, mapping)
    discard_stale(conn, document, start, end)
    for table, column in REFERENCES:
        _references(conn, document, table, column, (start, end, delta))
    conn.execute("DELETE FROM segments WHERE document_id=? AND idx>=? AND idx<?", (document, start, end))
    _shift(conn, document, "segments", "idx", end, delta)
    for index, ranges in ignored.items():
        write_ranges(conn, document, index, ranges)


def _move_preset_locators(
    conn: sqlite3.Connection, document: str, end: int, start: int, delta: int, mapping: dict[int, tuple[int, bool]]
) -> None:
    row = conn.execute("SELECT components_json FROM document_presets WHERE document_id=?", (document,)).fetchone()
    if not row:
        return
    components = json.loads(row[0])
    speakers = components.get("speakers")
    if not speakers:
        return
    moved = []
    for index, *details in speakers:
        if index >= end:
            moved.append([index + delta, *details])
        elif index < start:
            moved.append([index, *details])
        elif index in mapping:
            moved.append([mapping[index][0], *details])
    components["speakers"] = moved
    conn.execute(
        "UPDATE document_presets SET components_json=? WHERE document_id=?",
        (json.dumps(components), document),
    )


def _references(conn: sqlite3.Connection, document: str, table: str, column: str, bounds: tuple[int, int, int]) -> None:
    start, end, delta = bounds
    where = f" WHERE document_id=? AND {column}>=? AND {column}<?"
    matching = (
        "SELECT old FROM moved_anchor WHERE exact" if table == "sound_effects" else "SELECT old FROM moved_anchor"
    )
    unsafe = f" AND {column} NOT IN ({matching})"
    params = document, start, end
    if table != "progress":
        blocked = conn.execute(f"SELECT {column} FROM {table}" + where + unsafe + " LIMIT 1", params).fetchone()  # noqa: S608
        if blocked:
            kind = {"bookmarks": "bookmark", "segment_annotations": "sentence style", "sound_effects": "sound"}[table]
            raise ConflictError(
                f"This revision would detach a {kind} at document sentence {blocked[0] + 1}. "
                "Copy your edit before closing this dialog, then move or remove the item in the reader.",
                code="edit_anchor_conflict",
            )
    # Hold affected references at negative indexes while the suffix moves, then restore their
    # verified targets by row ID so a move cannot collide with a held unique bookmark.
    conn.execute("CREATE TEMP TABLE IF NOT EXISTS held (row_id INTEGER PRIMARY KEY, value INTEGER)")
    conn.execute("DELETE FROM held")
    conn.execute(
        f"INSERT INTO held SELECT rowid, COALESCE((SELECT new FROM moved_anchor WHERE old={table}.{column}),?) "  # noqa: S608
        f"FROM {table}" + where,
        (start, *params),
    )
    field = f"UPDATE {table} SET {column}="  # noqa: S608
    conn.execute(field + f"-{column}-1 WHERE rowid IN (SELECT row_id FROM held)")  # noqa: S608
    if delta:
        cond = f" WHERE document_id=? AND {column}>=? AND rowid NOT IN (SELECT row_id FROM held)"  # noqa: S608
        conn.execute(field + f"-{column}-1" + cond, (document, end))
        conn.execute(
            field + f"-{column}-1+? WHERE document_id=? AND {column}<0 AND rowid NOT IN (SELECT row_id FROM held)",  # noqa: S608
            (delta, document),
        )
    conn.execute(
        field + f"(SELECT value FROM held WHERE row_id={table}.rowid) WHERE rowid IN (SELECT row_id FROM held)"  # noqa: S608
    )
