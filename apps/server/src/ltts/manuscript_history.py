# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Store past manuscript revisions without copying unchanged chapter text.

Scope: Historical snapshots, chapter references and bounded retention within the caller's transaction.
Does NOT belong: Permissions, source editing or the active manuscript row.
"""

from __future__ import annotations

import hashlib
import json
import sqlite3

from ltts.errors import NotFoundError
from ltts.manuscript_models import Manuscript, ManuscriptChapter, ManuscriptRevision, RevisionReason
from ltts.manuscript_recovery_queue import queued_revisions

HISTORY_COUNT = 40  # including the current revision, which lives in the manuscript row
HISTORY_BYTES = 32 * 1024 * 1024  # uncompressed, distinct historical chapter text per manuscript


def revision_metadata(item: Manuscript, reason: RevisionReason) -> ManuscriptRevision:
    return ManuscriptRevision(
        title=item.title,
        author=item.author,
        revision=item.revision,
        saved_at=item.updated_at,
        chapter_count=item.chapter_count,
        word_count=item.word_count,
        reason=reason,
    )


def revisions(conn: sqlite3.Connection, manuscript_id: str) -> list[ManuscriptRevision]:
    rows = conn.execute(
        "SELECT title, author, revision, saved_at, chapter_count, word_count, reason "
        "FROM manuscript_revisions WHERE manuscript_id=? ORDER BY revision DESC",
        (manuscript_id,),
    )
    return [ManuscriptRevision.model_validate(dict(row)) for row in rows]


def archived_revision(conn: sqlite3.Connection, current: Manuscript, revision: int) -> Manuscript:
    row = conn.execute(
        "SELECT * FROM manuscript_revisions WHERE manuscript_id=? AND revision=?", (current.id, revision)
    ).fetchone()
    if row is None:
        raise NotFoundError("That manuscript revision is no longer available.", code="manuscript_revision_missing")
    chapters = conn.execute(
        "SELECT c.chapter_id AS id, c.title, b.text FROM manuscript_revision_chapters c "
        "JOIN manuscript_chapter_bodies b ON b.manuscript_id=c.manuscript_id AND b.digest=c.body_digest "
        "WHERE c.manuscript_id=? AND c.revision=? ORDER BY c.position",
        (current.id, revision),
    )
    return Manuscript(
        id=current.id,
        created_at=current.created_at,
        created_at_inferred=current.created_at_inferred,
        updated_at=row["saved_at"],
        title=row["title"],
        author=row["author"],
        chapters=[ManuscriptChapter.model_validate(dict(chapter)) for chapter in chapters],
        revision=revision,
        word_count=row["word_count"],
        chapter_count=row["chapter_count"],
    )


def archive(conn: sqlite3.Connection, item: Manuscript, reason: RevisionReason) -> None:
    conn.execute(
        "INSERT INTO manuscript_revisions VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (
            item.id,
            item.revision,
            item.updated_at,
            item.title,
            item.author,
            item.chapter_count,
            item.word_count,
            reason,
        ),
    )
    for position, chapter in enumerate(item.chapters):
        encoded = chapter.text.encode()
        digest = hashlib.sha256(encoded).hexdigest()
        conn.execute(
            "INSERT OR IGNORE INTO manuscript_chapter_bodies VALUES (?, ?, ?, ?)",
            (item.id, digest, chapter.text, len(encoded)),
        )
        conn.execute(
            "INSERT INTO manuscript_revision_chapters VALUES (?, ?, ?, ?, ?, ?)",
            (item.id, item.revision, position, chapter.id, chapter.title, digest),
        )
    _prune(conn, item.id, item.revision)


def _prune(conn: sqlite3.Connection, manuscript_id: str, previous_revision: int) -> None:
    # The last saved revision always survives, including when a large or unusually encoded draft
    # would otherwise exceed the storage target. Pending recovery points also survive until published.
    pinned = json.dumps(queued_revisions(conn, manuscript_id))
    conn.execute(
        "DELETE FROM manuscript_revisions WHERE manuscript_id=? AND revision<=? "
        "AND revision NOT IN (SELECT value FROM json_each(?))",
        (manuscript_id, previous_revision + 1 - HISTORY_COUNT, pinned),
    )
    _collect_bodies(conn, manuscript_id)
    while (
        conn.execute(
            "SELECT COALESCE(SUM(byte_size),0) FROM manuscript_chapter_bodies WHERE manuscript_id=?", (manuscript_id,)
        ).fetchone()[0]
        > HISTORY_BYTES
    ):
        deleted = conn.execute(
            "DELETE FROM manuscript_revisions WHERE manuscript_id=? AND revision=("
            "SELECT MIN(revision) FROM manuscript_revisions WHERE manuscript_id=? AND revision<? "
            "AND revision NOT IN (SELECT value FROM json_each(?)))",
            (manuscript_id, manuscript_id, previous_revision, pinned),
        )
        if not deleted.rowcount:
            return
        _collect_bodies(conn, manuscript_id)


def _collect_bodies(conn: sqlite3.Connection, manuscript_id: str) -> None:
    conn.execute(
        "DELETE FROM manuscript_chapter_bodies WHERE manuscript_id=? AND NOT EXISTS ("
        "SELECT 1 FROM manuscript_revision_chapters c WHERE c.manuscript_id=manuscript_chapter_bodies.manuscript_id "
        "AND c.body_digest=manuscript_chapter_bodies.digest)",
        (manuscript_id,),
    )
