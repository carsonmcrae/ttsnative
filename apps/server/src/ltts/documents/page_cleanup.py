# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Control which running page details a document reads.

Scope: Per-document settings and exact standalone page-edge matches mapped to existing speech skips.
Does NOT belong: Detecting page decorations, rendering speech, or removing displayed source text.
"""

from __future__ import annotations

import sqlite3
from itertools import groupby
from typing import Annotated

from pydantic import Field, field_validator

from ltts.common import ApiModel
from ltts.db import Database
from ltts.documents.ignored_text import require_idle_export
from ltts.documents.normalize import clean_inline
from ltts.documents.page_edges import MAX_PHRASE_LENGTH
from ltts.errors import ConflictError, NotFoundError

PAGE_EDGE_KIND = "pdf_page_edge"
PAGE_EDGE_VALUES = ("header", "footer")
_EDGE_PARAGRAPHS = """
WITH edges AS (
  SELECT s.paragraph_idx FROM segment_annotations a JOIN segments s
    ON s.document_id=a.document_id AND s.idx=a.segment_idx
  WHERE a.document_id=:document AND a.kind='pdf_page_edge'
)
SELECT s.paragraph_idx, s.idx, s.text, a.value FROM segments s
LEFT JOIN segment_annotations a ON a.document_id=s.document_id AND a.segment_idx=s.idx AND a.kind='pdf_page_edge'
WHERE s.document_id=:document AND s.paragraph_idx IN edges ORDER BY s.paragraph_idx,s.idx
"""
_FINDS = """
SELECT segment_idx, reason FROM (
  SELECT segment_idx, CASE WHEN json_valid(value) THEN json_extract(value,'$.skip') END AS reason
  FROM segment_annotations WHERE document_id=? AND kind='cleanup'
) WHERE reason IN ('header','footer','page_number')
"""


def page_cleanup_key(document: str) -> str:
    return f"pdf-page-cleanup/{document}"


def _literal(value: str) -> str:
    return clean_inline(value).casefold()


class PageCleanupUpdate(ApiModel, extra="forbid"):
    enabled: bool
    phrases: list[Annotated[str, Field(max_length=MAX_PHRASE_LENGTH)]] = Field(max_length=10)

    @field_validator("phrases")
    @classmethod
    def one_line_each(cls, phrases: list[str]) -> list[str]:
        if any("\r" in phrase or "\n" in phrase or not _literal(phrase) for phrase in phrases):
            raise ValueError("Enter a non-empty, single page-edge line for each phrase.")
        normalized: dict[str, str] = {}
        for phrase in phrases:
            normalized.setdefault(_literal(phrase), clean_inline(phrase))
        return list(normalized.values())


class PageCleanupOut(PageCleanupUpdate):
    available: bool
    can_match_phrases: bool
    detected_count: int
    matched_count: int


def _settings(conn: sqlite3.Connection, document: str, detected: dict[int, str]) -> PageCleanupUpdate:
    row = conn.execute("SELECT value_json FROM preferences WHERE key=?", (page_cleanup_key(document),)).fetchone()
    if row:
        return PageCleanupUpdate.model_validate_json(row[0])
    # Imports apply detected page cleanup. Preserve any prior whole-document undo.
    applied = conn.execute(
        """SELECT 1 FROM segment_annotations WHERE document_id=? AND kind='skip'
           AND value IN ('header','footer','page_number') LIMIT 1""",
        (document,),
    ).fetchone()
    return PageCleanupUpdate(enabled=not detected or applied is not None, phrases=[])


def _save(conn: sqlite3.Connection, document: str, settings: PageCleanupUpdate) -> None:
    conn.execute(
        "INSERT OR REPLACE INTO preferences (key,value_json) VALUES (?,?)",
        (page_cleanup_key(document), settings.model_dump_json()),
    )


def _source(conn: sqlite3.Connection, document: str) -> tuple[bool, dict[int, str]] | None:
    row = conn.execute("SELECT file_type FROM documents WHERE id=?", (document,)).fetchone()
    return (row[0] == "pdf", dict(conn.execute(_FINDS, (document,)))) if row is not None else None


def _require_source(conn: sqlite3.Connection, document: str) -> tuple[bool, dict[int, str]]:
    source = _source(conn, document)
    if source is None:
        raise NotFoundError("That document is no longer in the library.", code="document_not_found")
    return source


def _matches(conn: sqlite3.Connection, document: str, phrases: list[str]) -> tuple[bool, dict[int, str]]:
    matches: dict[int, str] = {}
    available = False
    literals = {_literal(phrase) for phrase in phrases}
    rows = conn.execute(_EDGE_PARAGRAPHS, {"document": document})
    for _, group in groupby(rows, key=lambda row: row[0]):
        segments = list(group)
        side = segments[0][3]
        if side not in PAGE_EDGE_VALUES or any(row[3] != side for row in segments):
            continue
        available = True
        if _literal(" ".join(row[2] for row in segments)) in literals:
            matches.update((row[1], side) for row in segments)
    return available, matches


def _insert(conn: sqlite3.Connection, document: str, skips: dict[int, str]) -> None:
    conn.executemany(
        "INSERT OR IGNORE INTO segment_annotations (document_id,segment_idx,kind,value) VALUES (?,?,'skip',?)",
        ((document, index, reason) for index, reason in skips.items()),
    )


def sync_full_cleanup(conn: sqlite3.Connection, document: str, *, enabled: bool) -> None:
    """Keep the existing Apply/Undo controls consistent with per-book page preferences."""
    source = _source(conn, document)
    if source is None:
        return
    pdf, detected = source
    if not pdf and not detected:
        return
    settings = _settings(conn, document, detected)
    _save(conn, document, settings.model_copy(update={"enabled": enabled}))
    if pdf and enabled and settings.phrases:
        _, matches = _matches(conn, document, settings.phrases)
        _insert(conn, document, matches)


class PageCleanupStore:
    def __init__(self, db: Database):
        self._db = db

    def get(self, document: str) -> PageCleanupOut:
        with self._db.connect() as conn:
            conn.execute("BEGIN")
            pdf, detected = _require_source(conn, document)
            if not pdf and not detected:
                return PageCleanupOut(
                    available=False,
                    enabled=False,
                    phrases=[],
                    can_match_phrases=False,
                    detected_count=0,
                    matched_count=0,
                )
            settings = _settings(conn, document, detected)
            can_match, matches = _matches(conn, document, settings.phrases) if pdf else (False, {})
        return _result(settings, detected, can_match, matches)

    def update(self, document: str, settings: PageCleanupUpdate) -> PageCleanupOut:
        with self._db.connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            pdf, detected = _require_source(conn, document)
            if not pdf and not detected:
                raise ConflictError(
                    "This document has no identified page details. Select individual text to ignore in the reader.",
                    code="page_cleanup_unavailable",
                )
            require_idle_export(conn, document)
            can_match, matches = _matches(conn, document, settings.phrases) if pdf else (False, {})
            if not can_match and settings.phrases:
                raise ConflictError(
                    "Extra phrases need standalone page-edge lines from a PDF with selectable text. "
                    "You can also select individual text to ignore in the reader.",
                    code="page_cleanup_no_margins",
                )
            _save(conn, document, settings)
            conn.execute(
                """DELETE FROM segment_annotations WHERE document_id=? AND kind='skip'
                   AND value IN ('header','footer','page_number')""",
                (document,),
            )
            if settings.enabled:
                _insert(conn, document, matches | detected)
        return _result(settings, detected, can_match, matches)


def _result(
    settings: PageCleanupUpdate, detected: dict[int, str], can_match: bool, matches: dict[int, str]
) -> PageCleanupOut:
    return PageCleanupOut(
        available=True,
        enabled=settings.enabled,
        phrases=settings.phrases,
        can_match_phrases=can_match,
        detected_count=len(detected),
        matched_count=len(matches),
    )
