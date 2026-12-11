# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Keep a bounded queue of revisions to protect before destructive edits.

Scope: Recovery intents in the existing SQLite preferences table, inside the save transaction.
Does NOT belong: Filesystem writes, editor commands or external retention policy.
"""

from __future__ import annotations

import json
import sqlite3
from typing import cast

from ltts.manuscript_models import Manuscript

PROTECTION_KEY = "manuscript-protection"
_QUEUE_PREFIX = "manuscript-recovery/"
_QUEUE_LIMIT = 8
_MIN_REPLACEMENT_CHARS = 120
_RETAINED_EDGE = 40


def queued_revisions(conn: sqlite3.Connection, manuscript_id: str) -> list[int]:
    row = conn.execute("SELECT value_json FROM preferences WHERE key=?", (_QUEUE_PREFIX + manuscript_id,)).fetchone()
    return cast(list[int], json.loads(row[0])) if row else []


def _save_queue(conn: sqlite3.Connection, manuscript_id: str, revisions: list[int]) -> None:
    key = _QUEUE_PREFIX + manuscript_id
    if revisions:
        conn.execute("INSERT OR REPLACE INTO preferences (key,value_json) VALUES (?,?)", (key, json.dumps(revisions)))
    else:
        conn.execute("DELETE FROM preferences WHERE key=?", (key,))


def queue_recovery(conn: sqlite3.Connection, item: Manuscript) -> None:
    settings = conn.execute("SELECT value_json FROM preferences WHERE key=?", (PROTECTION_KEY,)).fetchone()
    if settings and not json.loads(settings[0]).get("enabled", True):
        return
    revisions = [*queued_revisions(conn, item.id), item.revision]
    # Preserve the earliest pending point and the most recent changes during an extended outage.
    _save_queue(conn, item.id, [*revisions[:1], *revisions[1:][1 - _QUEUE_LIMIT :]])


def resolve_recovery(conn: sqlite3.Connection, manuscript_id: str, revision: int) -> None:
    revisions = queued_revisions(conn, manuscript_id)
    _save_queue(conn, manuscript_id, [number for number in revisions if number != revision])


def destructive_edit(current: Manuscript, replacement: Manuscript) -> bool:
    by_id = {chapter.id: chapter.text for chapter in replacement.chapters}
    for chapter in current.chapters:
        after = by_id.get(chapter.id)
        if after is None:
            return True
        if _substantial_replacement(chapter.text, after):
            return True
    return False


def _substantial_replacement(before: str, after: str) -> bool:
    if before == after or len(before) < _MIN_REPLACEMENT_CHARS:
        return False
    if len(after) * 2 <= len(before):
        return True
    # Meaningful unchanged edges differentiate full replacement from a routine interior edit.
    return not (after.startswith(before[:_RETAINED_EDGE]) or after.endswith(before[-_RETAINED_EDGE:]))
