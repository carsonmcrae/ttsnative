# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Transactionally edit paragraphs and retain reversible, versioned text history.

Scope: A write lock and a document revision reject stale changes, resegment changed text and
update counts and references together. History grows with changed paragraphs only.
Does NOT belong: Transport, binary source retention or rendering derived files.
"""

from __future__ import annotations

import json
import sqlite3
from dataclasses import dataclass
from typing import Any, cast

from ltts.common import utc_now
from ltts.db import Database
from ltts.documents import edit_cleanup, paragraph_indents
from ltts.documents.comments import changes, move_comments
from ltts.documents.edit_anchors import remap
from ltts.documents.edit_blocks import (
    Location,
    get_rows,
    heading_title,
    insertion_point,
    origin,
    paragraph_span,
    pieces,
    text_of,
)
from ltts.documents.edit_models import EditorState, EditOut, EditRequest, RestoreRequest
from ltts.documents.emphasis import restore_emphasis
from ltts.documents.normalize import clean_text, word_count
from ltts.documents.paragraph_indents import IndentPlan, Indents
from ltts.documents.structures import BlockKind, Indentation, ParagraphFormat
from ltts.errors import ConflictError, NotFoundError


@dataclass(frozen=True, slots=True)
class _Change:
    before: str
    after: str
    prior: Indents
    updated: Indents


def version(conn: sqlite3.Connection, document: str) -> int:
    return int(
        conn.execute(
            "SELECT COALESCE(MAX(version),0) FROM paragraph_edits WHERE document_id=?", (document,)
        ).fetchone()[0]
    )


def state(db: Database, document: str) -> EditorState:
    with db.connect() as conn:
        conn.execute("BEGIN")
        _document(conn, document)
        history = [
            EditOut(
                version=r["version"],
                section_index=r["section_idx"],
                paragraph_index=r["paragraph_idx"],
                before=r["before_text"],
                after=r["after_text"],
                created_at=r["created_at"],
                active=r["active"],
                action=r["action"],
                indentation_changed=r["before_indents"] is not None,
            )
            for r in conn.execute(
                "SELECT * FROM paragraph_edits WHERE document_id=? ORDER BY version DESC", (document,)
            )
        ]
        has_source = conn.execute("SELECT 1 FROM document_sources WHERE document_id=?", (document,)).fetchone()
        return EditorState(version=version(conn, document), has_source=bool(has_source), history=history)


def _document(conn: sqlite3.Connection, document: str) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM documents WHERE id=?", (document,)).fetchone()
    if row is None:
        raise NotFoundError("That document no longer exists.", code="document_not_found")
    return cast(sqlite3.Row, row)


def _lock(conn: sqlite3.Connection, document: str, expected: int) -> None:
    conn.execute("BEGIN IMMEDIATE")
    _document(conn, document)
    if expected != version(conn, document):
        raise ConflictError("A newer edit was saved. Reload the paragraph before saving.", code="stale_revision")


def _require_idle_export(conn: sqlite3.Connection, document: str) -> None:
    if conn.execute(
        """SELECT 1 FROM jobs WHERE kind='export' AND status IN ('queued','running')
                       AND json_extract(payload_json,'$.documentId')=?""",
        (document,),
    ).fetchone():
        raise ConflictError("Pause the active audiobook export before editing its text.", code="edit_during_export")


def _check_size(count: int, limit: int | None, chars: int) -> None:
    if count < 1:
        raise ConflictError("Keep at least one sentence in each section.", code="empty_section")
    if limit is not None and chars > limit:
        raise ConflictError("This edit exceeds the document text limit.", code="text_limit")


def _apply(
    conn: sqlite3.Connection,
    loc: Location,
    text: str,
    limit: int | None,
    *,
    action: str = "edit",
    indent_plan: IndentPlan = paragraph_indents.carry,
) -> None:
    doc = _document(conn, loc.document)
    sections: list[dict[str, Any]] = json.loads(doc["sections_json"])
    old = get_rows(conn, loc)
    before = text_of(old)
    start, kind = (old[0]["idx"], cast(BlockKind, old[0]["kind"])) if old else insertion_point(conn, loc)
    after = clean_text(text)
    original_indents: dict[int, Indentation | None] = {row["paragraph_idx"]: row["indentation"] for row in old}
    prior = list(original_indents.values())
    if before == after:
        _reformat(conn, loc, kind, before, original_indents, (action, indent_plan))
        return
    _require_idle_export(conn, loc.document)
    new = pieces(conn, loc, kind, after)
    new_ids = list(dict.fromkeys(s.paragraph_index for s in new))
    updated = indent_plan(prior, len(new_ids))
    original = conn.execute(
        "SELECT json_extract(formatting, ?) FROM document_sources WHERE document_id=?",
        (f'$."{loc.root}"', loc.document),
    ).fetchone()
    if original and original[0]:
        restore_emphasis(new, ParagraphFormat(**json.loads(original[0])))
    delta = len(new) - len(old)
    section = sections[loc.section]
    count = section["segment_count"] + delta
    chars = sum(len(s.text) + 1 for s in new) - sum(len(r["text"]) + 1 for r in old)
    _check_size(count, limit, doc["char_count"] + chars)
    end = section["start_segment"] + section["segment_count"]
    if new:
        new[-1].boundary = "section" if start + len(old) == end else "paragraph"
    recorded = edit_cleanup.capture(conn, loc, start, start + len(old))
    remap(conn, loc.document, start, old, new)
    conn.executemany(
        """INSERT INTO segments (document_id,idx,section_idx,paragraph_idx,kind,boundary,text,emphasis_json)
           VALUES (?,?,?,?,?,?,?,?)""",
        [
            (
                loc.document,
                start + i,
                loc.section,
                s.paragraph_index,
                s.kind,
                s.boundary,
                s.text,
                json.dumps(s.emphasis),
            )
            for i, s in enumerate(new)
        ],
    )
    conn.execute(
        "UPDATE segments SET boundary='section' WHERE document_id=? AND idx=?", (loc.document, end + delta - 1)
    )
    if not old and start == end:
        conn.execute(
            "UPDATE segments SET boundary='paragraph' WHERE document_id=? AND idx=?", (loc.document, start - 1)
        )
    if kind == "heading" and heading_title(before) == section["title"] and after:
        section["title"] = heading_title(after)
    section["segment_count"] = count
    for later in sections[loc.section + 1 :]:
        later["start_segment"] += delta
    words = sum(word_count(s.text) for s in new) - sum(word_count(r["text"]) for r in old)
    conn.execute(
        """UPDATE documents SET sections_json=?, char_count=char_count+?, word_count=word_count+?,
                    segment_count=segment_count+? WHERE id=?""",
        (json.dumps(sections), chars, words, delta, loc.document),
    )
    conn.execute(
        "UPDATE progress SET segment_idx=MIN(segment_idx,?) WHERE document_id=?",
        (doc["segment_count"] + delta - 1, loc.document),
    )
    conn.execute("DELETE FROM sound_analyses WHERE document_id=? AND section_idx=?", (loc.document, loc.section))
    actual = text_of(get_rows(conn, loc))
    edit_cleanup.recover(conn, loc, start, actual)
    move_comments(conn, loc, before, actual)
    if prior != updated or list(original_indents) != new_ids:
        paragraph_indents.write(conn, loc.document, list(original_indents), new_ids, updated)
    _record(conn, loc, kind, _Change(before, actual, prior, updated), action, recorded)


def _reformat(
    conn: sqlite3.Connection,
    loc: Location,
    kind: BlockKind,
    text: str,
    original: dict[int, Indentation | None],
    change: tuple[str, IndentPlan],
) -> None:
    action, plan = change
    old = list(original.values())
    updated = plan(old, len(old))
    if updated != old:
        ids = list(original)
        paragraph_indents.write(conn, loc.document, ids, ids, updated)
        _record(conn, loc, kind, _Change(text, text, old, updated), action, "[]")


def _record(
    conn: sqlite3.Connection,
    loc: Location,
    kind: BlockKind,
    change: _Change,
    action: str,
    cleanup: str,
) -> None:
    has_indent_change = change.prior != change.updated and any(change.prior + change.updated)
    conn.execute(
        """INSERT INTO paragraph_edits
                    (document_id,version,section_idx,paragraph_idx,kind,before_text,after_text,created_at,
                     active,action,cleanup_before,before_indents,after_indents) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        (
            loc.document,
            version(conn, loc.document) + 1,
            loc.section,
            loc.root,
            kind,
            change.before,
            change.after,
            utc_now(),
            action == "edit",
            action,
            cleanup,
            json.dumps(change.prior) if has_indent_change else None,
            json.dumps(change.updated) if has_indent_change else None,
        ),
    )


def apply(db: Database, document: str, body: EditRequest, limit: int | None) -> None:
    with db.connect() as conn:
        _lock(conn, document, body.expected_version)
        root = origin(conn, document, body.paragraph_index)
        loc = Location(document, body.section_index, root)
        rows = get_rows(conn, loc)
        start, target = paragraph_span(rows, body.paragraph_index)
        if body.expected_text is not None and target != body.expected_text:
            raise ConflictError("This paragraph has changed. Reload it before saving.", code="stale_paragraph")
        whole = text_of(rows)
        ids = list(dict.fromkeys(row["paragraph_idx"] for row in rows))
        index = ids.index(body.paragraph_index)
        if body.indentation is not None and rows[0]["kind"] != "paragraph":
            raise ConflictError("Indentation is available for paragraphs.", code="indentation_requires_paragraph")
        _apply(
            conn,
            loc,
            whole[:start] + body.text + whole[start + len(target) :],
            limit,
            indent_plan=lambda prior, count: paragraph_indents.replace(
                prior, count, index, body.indentation, changed="indentation" in body.model_fields_set
            ),
        )


def _replacement(expected: str, replacement: str, current: str) -> str:
    if expected == current:
        return replacement
    begin, suffix = changes(expected, replacement)
    stop = len(expected) - suffix
    left, right = changes(expected, current)
    inserted = replacement[begin : len(replacement) - suffix]
    if stop <= left and (begin < stop or stop < left):
        return current[:begin] + inserted + current[stop:]
    if begin >= len(expected) - right and (begin < stop or begin > len(expected) - right):
        shift = len(current) - len(expected)
        return current[: begin + shift] + inserted + current[stop + shift :]
    raise ConflictError("A later change overlaps this edit. Undo that change first.", code="edit_overlap")


def _undo(conn: sqlite3.Connection, document: str, edit: int, limit: int | None) -> None:
    row = conn.execute("SELECT * FROM paragraph_edits WHERE document_id=? AND version=?", (document, edit)).fetchone()
    if row is None:
        raise NotFoundError("That edit does not exist.", code="edit_missing")
    if row["action"] != "edit":
        raise ConflictError("Choose the original text correction to undo or redo it.", code="edit_action")
    loc = Location(document, row["section_idx"], row["paragraph_idx"])
    expected, replacement = (
        (row["after_text"], row["before_text"]) if row["active"] else (row["before_text"], row["after_text"])
    )
    current = text_of(get_rows(conn, loc))
    expected_indents, replacement_indents = (
        (row["after_indents"], row["before_indents"])
        if row["active"]
        else (row["before_indents"], row["after_indents"])
    )
    _apply(
        conn,
        loc,
        current if expected == replacement else _replacement(expected, replacement, current),
        limit,
        action="undo" if row["active"] else "redo",
        indent_plan=lambda prior, count: paragraph_indents.undo(prior, count, expected_indents, replacement_indents),
    )
    conn.execute("UPDATE paragraph_edits SET active=1-active WHERE document_id=? AND version=?", (document, edit))


def restore(db: Database, document: str, body: RestoreRequest, limit: int | None) -> None:
    with db.connect() as conn:
        _lock(conn, document, body.expected_version)
        if body.edit_id is not None:
            if body.section_index is not None:
                raise ConflictError("Choose either an edit or a section to restore.", code="restore_scope")
            _undo(conn, document, body.edit_id, limit)
            return
        rows = conn.execute(
            """SELECT * FROM paragraph_edits WHERE document_id=? AND (? IS NULL OR section_idx=?)
                               ORDER BY version""",
            (document, body.section_index, body.section_index),
        ).fetchall()
        targets: dict[tuple[int, int], str] = {}
        for row in rows:
            targets.setdefault((row["section_idx"], row["paragraph_idx"]), row["before_text"])
        source = conn.execute("SELECT formatting FROM document_sources WHERE document_id=?", (document,)).fetchone()
        formatting = json.loads(source["formatting"]) if source is not None else {}
        # Restoring a long paragraph before shortening another can temporarily exceed the book's
        # limit. Only the complete restored version becomes visible outside this transaction.
        for (section, root), original in targets.items():
            indentation: Indentation | None = formatting.get(str(root), {}).get("indentation")

            def restore_indentation(_prior: Indents, count: int, initial: Indentation | None = indentation) -> Indents:
                return [initial] * count

            _apply(
                conn,
                Location(document, section, root),
                original,
                None,
                action="restore",
                indent_plan=restore_indentation,
            )
        if limit is not None and _document(conn, document)["char_count"] > limit:
            raise ConflictError("The restored version exceeds the document text limit.", code="text_limit")
        conn.execute(
            """UPDATE paragraph_edits SET active=0 WHERE document_id=? AND version<=?
                        AND (? IS NULL OR section_idx=?)""",
            (document, body.expected_version, body.section_index, body.section_index),
        )
