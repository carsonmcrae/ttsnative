# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Write and store an original manuscript directly in TTSNative.

Scope: Ordered chapters, optimistic editing, manuscript downloads, and explicit snapshots for reading.
Does NOT belong: Automatic replacement of published reading copies or their annotations.
"""

from __future__ import annotations

import codecs
import hashlib
import json
import sqlite3
from typing import Annotated, cast
from urllib.parse import quote

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import TypeAdapter

from ltts.common import ensure_free_space, new_id, utc_now
from ltts.container import ServicesDep
from ltts.db import BEGIN_IMMEDIATE
from ltts.documents.schemas import DocumentDetail
from ltts.errors import AppError, ConflictError, ForbiddenError, NotFoundError
from ltts.manuscript_export import DOWNLOAD_TYPES, ManuscriptDownload, markdown_manuscript, render_manuscript
from ltts.manuscript_history import archive, archived_revision, revision_metadata, revisions
from ltts.manuscript_models import (
    Manuscript,
    ManuscriptChapter,
    ManuscriptId,
    ManuscriptRevision,
    ManuscriptStart,
    ManuscriptSummary,
    ManuscriptWrite,
    RestoreManuscriptRevision,
    RevisionNumber,
    RevisionReason,
    count_manuscript_words,
)
from ltts.storage_router import local_peer

_TABLE_LIMIT = 100
_CHAPTERS = TypeAdapter(list[ManuscriptChapter])


def _host(request: Request, services: ServicesDep) -> None:
    if not local_peer(request, services) or services.lan.serving(request.scope):
        raise ForbiddenError("Write manuscripts on the computer running TTSNative.", code="not_allowed_remotely")


router = APIRouter(prefix="/api/manuscripts", tags=["manuscripts"], dependencies=[Depends(_host)])


@router.get("")
def list_manuscripts(services: ServicesDep) -> list[ManuscriptSummary]:
    with services.db.connect() as conn:
        rows = conn.execute(
            "SELECT id,title,author,revision,updated_at,created_at,created_at_inferred,word_count,"
            "json_array_length(chapters) AS chapter_count,"
            "CASE WHEN word_count IS NULL THEN chapters END AS legacy_chapters "
            "FROM manuscripts ORDER BY updated_at DESC,title,id"
        ).fetchall()
    result = []
    for row in rows:
        data = dict(row)
        legacy = data.pop("legacy_chapters")
        if legacy is not None:
            data["word_count"] = count_manuscript_words(_CHAPTERS.validate_json(legacy))
        result.append(ManuscriptSummary.model_validate(data))
    return result


@router.post("", status_code=201)
def start_manuscript(body: ManuscriptStart, services: ServicesDep) -> Manuscript:
    now = utc_now()
    item = Manuscript(
        id=new_id(),
        title=body.title,
        author="",
        revision=1,
        updated_at=now,
        created_at=now,
        created_at_inferred=False,
        word_count=0,
        chapter_count=1,
        chapters=[ManuscriptChapter(id=new_id(), title="Chapter 1", text="")],
    )
    with services.db.connect() as conn:
        conn.execute(BEGIN_IMMEDIATE)
        if conn.execute("SELECT COUNT(*) FROM manuscripts").fetchone()[0] >= _TABLE_LIMIT:
            raise ConflictError("Your writing desk already has 100 manuscripts.", code="manuscript_limit")
        conn.execute(
            "INSERT INTO manuscripts "
            "(id,title,author,revision,updated_at,chapters,created_at,word_count,revision_reason) "
            "VALUES (?, ?, '', 1, ?, ?, ?, 0, 'created')",
            (item.id, item.title, now, _chapter_data(item.chapters), now),
        )
    return item


@router.get("/{manuscript_id}")
def get_manuscript(manuscript_id: ManuscriptId, services: ServicesDep) -> Manuscript:
    with services.db.connect() as conn:
        return _current(conn, manuscript_id)[0]


def _current(conn: sqlite3.Connection, manuscript_id: str) -> tuple[Manuscript, RevisionReason]:
    row = conn.execute("SELECT * FROM manuscripts WHERE id=?", (manuscript_id,)).fetchone()
    if row is None:
        raise NotFoundError("That manuscript no longer exists.", code="manuscript_missing")
    chapters = _CHAPTERS.validate_json(row["chapters"])
    data = dict(row)
    reason = cast(RevisionReason, data.pop("revision_reason"))
    if data["word_count"] is None:
        data["word_count"] = count_manuscript_words(chapters)
    return Manuscript.model_validate({**data, "chapters": chapters, "chapter_count": len(chapters)}), reason


def _chapter_data(chapters: list[ManuscriptChapter]) -> str:
    return json.dumps([chapter.model_dump() for chapter in chapters], ensure_ascii=False)


@router.put("/{manuscript_id}")
def save_manuscript(manuscript_id: ManuscriptId, body: ManuscriptWrite, services: ServicesDep) -> Manuscript:
    if len({chapter.id for chapter in body.chapters}) != len(body.chapters):
        raise AppError("Each chapter needs its own identifier.", code="duplicate_chapter")
    if sum(len(chapter.text) for chapter in body.chapters) > services.settings.max_text_chars:
        raise AppError("The manuscript exceeds this library’s text limit.", code="manuscript_text_limit")
    words = count_manuscript_words(body.chapters)
    with services.db.connect() as conn:
        conn.execute(BEGIN_IMMEDIATE)
        current, reason = _current(conn, manuscript_id)
        _check_revision(current, body.revision)
        author = " ".join(body.author.split())
        if (body.title, author, body.chapters) == (current.title, current.author, current.chapters):
            return current
        item = current.model_copy(
            update={
                "title": body.title,
                "author": author,
                "chapters": body.chapters,
                "chapter_count": len(body.chapters),
                "word_count": words,
            }
        )
        return _replace(conn, current, reason, item, "saved")


def _check_revision(current: Manuscript, expected: int) -> None:
    if current.revision != expected:
        raise ConflictError("This draft changed elsewhere. Reopen it before saving.", code="manuscript_changed")


def _replace(
    conn: sqlite3.Connection,
    current: Manuscript,
    before: RevisionReason,
    replacement: Manuscript,
    reason: RevisionReason,
) -> Manuscript:
    archive(conn, current, before)
    item = replacement.model_copy(update={"updated_at": utc_now(), "revision": current.revision + 1})
    conn.execute(
        "UPDATE manuscripts SET title=?,author=?,chapters=?,updated_at=?,revision=?,word_count=?,revision_reason=? "
        "WHERE id=?",
        (
            item.title,
            item.author,
            _chapter_data(item.chapters),
            item.updated_at,
            item.revision,
            item.word_count,
            reason,
            item.id,
        ),
    )
    return item


@router.get("/{manuscript_id}/revisions")
def list_manuscript_revisions(manuscript_id: ManuscriptId, services: ServicesDep) -> list[ManuscriptRevision]:
    with services.db.connect() as conn:
        conn.execute("BEGIN")
        current, reason = _current(conn, manuscript_id)
        return [revision_metadata(current, reason), *revisions(conn, manuscript_id)]


@router.get("/{manuscript_id}/revisions/{revision}")
def get_manuscript_revision(manuscript_id: ManuscriptId, revision: RevisionNumber, services: ServicesDep) -> Manuscript:
    with services.db.connect() as conn:
        conn.execute("BEGIN")
        current, _ = _current(conn, manuscript_id)
        return current if revision == current.revision else archived_revision(conn, current, revision)


@router.post("/{manuscript_id}/revisions/{revision}/restore")
def restore_manuscript_revision(
    manuscript_id: ManuscriptId, revision: RevisionNumber, body: RestoreManuscriptRevision, services: ServicesDep
) -> Manuscript:
    with services.db.connect() as conn:
        conn.execute(BEGIN_IMMEDIATE)
        current, reason = _current(conn, manuscript_id)
        _check_revision(current, body.expected_revision)
        if revision == current.revision:
            return current
        replacement = archived_revision(conn, current, revision)
        return _replace(conn, current, reason, replacement, "restored")


@router.get("/{manuscript_id}/export", response_class=Response)
def export_manuscript(
    manuscript_id: ManuscriptId, services: ServicesDep, options: Annotated[ManuscriptDownload, Query()]
) -> Response:
    item = get_manuscript(manuscript_id, services)
    fmt = options.format
    name = quote(item.title, safe="")
    return Response(
        render_manuscript(item, options),
        media_type=DOWNLOAD_TYPES[fmt],
        headers={"Content-Disposition": f"attachment; filename=manuscript.{fmt}; filename*=UTF-8''{name}.{fmt}"},
    )


@router.post("/{manuscript_id}/read", status_code=201)
def read_manuscript(manuscript_id: ManuscriptId, services: ServicesDep) -> DocumentDetail:
    item = get_manuscript(manuscript_id, services)
    if not any(chapter.text.strip() for chapter in item.chapters):
        raise AppError("Write some text before opening a reading copy.", code="empty_manuscript")
    source = codecs.BOM_UTF8 + markdown_manuscript(item, cover=False).encode()
    folder = services.settings.path("tmp")
    ensure_free_space(folder, len(source), services.settings.min_free_disk_mb)
    path = folder / f"{new_id()}.md"
    try:
        path.write_bytes(source)
        return services.document_service.ingest_file(
            path,
            item.title.replace("/", "–").replace("\\", "–") + ".md",
            len(source),
            hashlib.sha256(source).hexdigest(),
            title=f"{item.title} — reading copy (rev. {item.revision})",
            author=item.author,
        )
    finally:
        path.unlink(missing_ok=True)
