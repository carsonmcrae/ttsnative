# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Write and store an original manuscript directly in TTSNative.

Scope: Ordered chapters, optimistic editing, manuscript downloads, and explicit snapshots for reading.
Does NOT belong: Automatic replacement of published reading copies or their annotations.
"""

from __future__ import annotations

import codecs
import hashlib
import sqlite3
from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import TypeAdapter

from ltts.common import ensure_free_space, new_id
from ltts.container import Services, ServicesDep
from ltts.db import BEGIN_IMMEDIATE
from ltts.documents.authoring_preview import AuthoringPreview
from ltts.documents.schemas import MAX_TITLE_CHARS, DocumentDetail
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
from ltts.manuscript_recovery_queue import destructive_edit, queue_recovery
from ltts.manuscript_store import chapter_data, current_manuscript, insert_manuscript, manuscript_saved_at
from ltts.storage_router import local_peer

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
    now = manuscript_saved_at()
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
        insert_manuscript(conn, item, "created")
    services.manuscript_protection.saved()
    return item


@router.get("/{manuscript_id}")
def get_manuscript(manuscript_id: ManuscriptId, services: ServicesDep) -> Manuscript:
    with services.db.connect() as conn:
        return current_manuscript(conn, manuscript_id)[0]


@router.put("/{manuscript_id}")
def save_manuscript(
    manuscript_id: ManuscriptId,
    body: ManuscriptWrite,
    services: ServicesDep,
    protect_previous: Annotated[bool, Query(description="Preserve a recovery point before a bulk edit.")] = False,
) -> Manuscript:
    if len({chapter.id for chapter in body.chapters}) != len(body.chapters):
        raise AppError("Each chapter needs its own identifier.", code="duplicate_chapter")
    if sum(len(chapter.text) for chapter in body.chapters) > services.settings.max_text_chars:
        raise AppError("The manuscript exceeds this library’s text limit.", code="manuscript_text_limit")
    words = count_manuscript_words(body.chapters)
    with services.db.connect() as conn:
        conn.execute(BEGIN_IMMEDIATE)
        current, reason = current_manuscript(conn, manuscript_id)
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
        if protect_previous or destructive_edit(current, item):
            queue_recovery(conn, current)
        item = _replace(conn, current, reason, item, "saved")
    services.manuscript_protection.saved()
    return item


@router.delete("/{manuscript_id}", status_code=204)
def delete_manuscript(
    manuscript_id: ManuscriptId,
    services: ServicesDep,
    expected_revision: Annotated[int, Query(ge=1)],
) -> Response:
    """Remove the working manuscript and its internal history, not independent copies."""
    with services.db.connect() as conn:
        conn.execute(BEGIN_IMMEDIATE)
        current, _ = current_manuscript(conn, manuscript_id)
        _check_revision(current, expected_revision)
        conn.execute("DELETE FROM manuscripts WHERE id=?", (manuscript_id,))
    return Response(status_code=204)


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
    item = replacement.model_copy(update={"updated_at": manuscript_saved_at(), "revision": current.revision + 1})
    conn.execute(
        "UPDATE manuscripts SET title=?,author=?,chapters=?,updated_at=?,revision=?,word_count=?,revision_reason=? "
        "WHERE id=?",
        (
            item.title,
            item.author,
            chapter_data(item.chapters),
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
        current, reason = current_manuscript(conn, manuscript_id)
        return [revision_metadata(current, reason), *revisions(conn, manuscript_id)]


@router.get("/{manuscript_id}/revisions/{revision}")
def get_manuscript_revision(manuscript_id: ManuscriptId, revision: RevisionNumber, services: ServicesDep) -> Manuscript:
    with services.db.connect() as conn:
        conn.execute("BEGIN")
        current, _ = current_manuscript(conn, manuscript_id)
        return current if revision == current.revision else archived_revision(conn, current, revision)


@router.post("/{manuscript_id}/revisions/{revision}/restore")
def restore_manuscript_revision(
    manuscript_id: ManuscriptId, revision: RevisionNumber, body: RestoreManuscriptRevision, services: ServicesDep
) -> Manuscript:
    with services.db.connect() as conn:
        conn.execute(BEGIN_IMMEDIATE)
        current, reason = current_manuscript(conn, manuscript_id)
        _check_revision(current, body.expected_revision)
        if revision == current.revision:
            return current
        replacement = archived_revision(conn, current, revision)
        queue_recovery(conn, current)
        item = _replace(conn, current, reason, replacement, "restored")
    services.manuscript_protection.saved()
    return item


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
def read_manuscript(
    manuscript_id: ManuscriptId,
    services: ServicesDep,
    chapter_id: Annotated[str | None, Query(pattern=r"^[0-9a-f]{32}$")] = None,
    expected_revision: Annotated[int | None, Query(ge=1)] = None,
    authoring_preview: Annotated[bool, Query()] = False,
) -> DocumentDetail:
    item = get_manuscript(manuscript_id, services)
    if expected_revision is not None:
        _check_revision(item, expected_revision)
    label = item.title
    if chapter_id is not None:
        chapter = next((chapter for chapter in item.chapters if chapter.id == chapter_id), None)
        if chapter is None:
            raise NotFoundError("That chapter is no longer in the manuscript.", code="chapter_missing")
        item = item.model_copy(update={"chapters": [chapter]})
        label += " — " + chapter.title
    if not any(chapter.text.strip() for chapter in item.chapters):
        raise AppError("Write some text before opening a reading copy.", code="empty_manuscript")
    source = codecs.BOM_UTF8 + markdown_manuscript(item, cover=False).encode()
    digest = hashlib.sha256(source).hexdigest()
    if not authoring_preview:
        return _ingest_reading_copy(services, item, source, digest, f"{label} — reading copy (rev. {item.revision})")
    identity = f"{item.revision}/{item.updated_at}/{digest}"
    preview = AuthoringPreview(f"{item.id}/{chapter_id or 'whole'}", identity)
    suffix = f" — narration preview (rev. {item.revision})"
    title = label[: MAX_TITLE_CHARS - len(suffix)].rstrip() + suffix
    with preview.lock():
        if document_id := preview.reusable_document(services.db):
            try:
                existing = services.document_repo.get(document_id, opened=False)
            except NotFoundError:
                pass  # The owner removed the preview after the lookup.
            else:
                if not existing.has_cover:
                    return existing
        return _ingest_reading_copy(services, item, source, digest, title, preview)


def _ingest_reading_copy(
    services: Services,
    item: Manuscript,
    source: bytes,
    digest: str,
    title: str,
    preview: AuthoringPreview | None = None,
) -> DocumentDetail:
    folder = services.settings.path("tmp")
    ensure_free_space(folder, len(source), services.settings.min_free_disk_mb)
    path = folder / f"{new_id()}.md"
    try:
        path.write_bytes(source)
        return services.document_service.ingest_file(
            path,
            item.title.replace("/", "–").replace("\\", "–") + ".md",
            len(source),
            digest,
            title=title,
            author=item.author,
            preview=preview,
        )
    finally:
        path.unlink(missing_ok=True)
