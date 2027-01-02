# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: HTTP endpoints for the document library.

Scope: Raw-body uploads (no multipart parser), pasted text, web pages by link (from this computer
only, see ``require_local_client``), library listing, document detail,
section contents and corrections (rename, move a section's start), search, bookmarks with notes,
reading progress and deletion.
Blocking work runs in the thread pool.
Does NOT belong: Ingestion rules (``service.py``) or audio (``synthesis``).
"""

from __future__ import annotations

import ipaddress
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path as FilePath
from typing import Annotated

from fastapi import APIRouter, Path, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse

from ltts.common import new_id, save_request_body
from ltts.container import Services, ServicesDep
from ltts.documents.bookmarks import BookmarkIn, BookmarkOut, NoteUpdate
from ltts.documents.markdown_review import MarkdownPreview, MarkdownPreviewInput, MarkdownReadingPreview
from ltts.documents.schemas import (
    DocumentDetail,
    DocumentSummary,
    LargeDocumentReview,
    PasteTextRequest,
    PdfPreview,
    PdfPreviewCommit,
    ProgressUpdate,
    SearchResults,
    SectionContent,
    SectionUpdate,
    SimpleTtsText,
    WebPageRequest,
)
from ltts.errors import ConflictError, DocumentExtractionError, ForbiddenError
from ltts.exports.models import ExportRequest
from ltts.jobs import JobOut
from ltts.storage_router import require_host

router = APIRouter(prefix="/api/documents", tags=["documents"])
simple_tts_router = APIRouter(prefix="/api/simple-tts", tags=["simple-tts"])
DocumentId = Annotated[str, Path(pattern=r"^[0-9a-f]{32}$")]
BookmarkId = Annotated[str, Path(pattern=r"^[0-9a-f]{32}$")]
MAX_SEARCH_HITS = 200
_PREVIEW_LOCAL_ONLY = "PDF previews can only be reviewed on the computer running TTSNative."
_MARKDOWN_LOCAL_ONLY = "Markdown previews can only be reviewed on the computer running TTSNative."


@router.get("")
def list_documents(services: ServicesDep) -> list[DocumentSummary]:
    return services.document_repo.list_all()


@router.post("/upload", status_code=201, response_model=DocumentDetail, responses={200: {"model": LargeDocumentReview}})
async def upload_document(
    request: Request,
    services: ServicesDep,
    filename: Annotated[str, Query(min_length=1, max_length=255)],
    large_text: Annotated[str | None, Query(alias="largeText", pattern=r"^(review|[a-f0-9]{64})$")] = None,
    epub_sections: Annotated[str | None, Query(alias="epubSections", pattern=r"^[01]+$")] = None,
) -> DocumentDetail | JSONResponse:
    """Offer local review before saving. Confirmation only applies to the same file bytes."""
    if large_text is not None:
        require_host(request, services)
    review = large_text == "review"
    if epub_sections is not None and (review or large_text is None):
        raise ConflictError("Review the book before choosing chapters.", code="invalid_chapters")
    async with _receive_upload(request, services) as (target, size, digest):
        budget = None
        if large_text is not None and not review:
            if large_text != digest:
                raise ConflictError("The file changed. Choose it again to review it.", code="changed_upload")
            # Raw text is bounded by its source. Compressed formats retain their independent expansion budget.
            budget = max(size, services.document_service.limits.max_archive_uncompressed_bytes)
        try:
            return await run_in_threadpool(
                services.document_service.ingest_file,
                target,
                filename,
                size,
                digest,
                verified_text_chars=budget,
                review_large=review,
                epub_sections=epub_sections,
            )
        except DocumentExtractionError as exc:
            if not review or exc.code != "text_limit":
                raise
            notice = LargeDocumentReview(
                digest=digest,
                threshold=services.settings.max_text_chars,
                characters=exc.details.get("characters"),
                chapters=exc.details.get("chapters", []),
            )
            return JSONResponse(notice.model_dump(by_alias=True))


@simple_tts_router.post("/open")
async def open_simple_tts_file(
    request: Request,
    services: ServicesDep,
    filename: Annotated[str, Query(min_length=1, max_length=255)],
) -> SimpleTtsText:
    """Return editable text for Simple TTS without creating a library entry."""
    async with _receive_upload(request, services) as (target, _, _):
        text = await run_in_threadpool(services.document_service.extract_simple_tts, target, filename)
    return SimpleTtsText(text=text)


@simple_tts_router.post("/export", status_code=202)
def export_simple_tts(
    body: SimpleTtsText,
    request: Request,
    services: ServicesDep,
    voice_id: Annotated[str, Query(alias="voiceId", min_length=1, max_length=160)],
) -> JobOut:
    require_local_client(request, "Save Simple TTS audio on the computer running TTSNative.")
    services.engines.resolve(voice_id)
    document = services.document_service.ingest_text(body.text, "Simple TTS clip")
    return services.exports.start(ExportRequest(document_id=document.id, voice_id=voice_id, format="wav"))


@asynccontextmanager
async def _receive_upload(request: Request, services: Services) -> AsyncIterator[tuple[FilePath, int, str]]:
    target = upload_target(services)
    try:
        size, digest = await save_request_body(request, target, reserve_mb=services.settings.min_free_disk_mb)
        yield target, size, digest
    finally:
        target.unlink(missing_ok=True)


def upload_target(services: Services) -> FilePath:
    return services.settings.path("tmp") / f"{new_id()}.upload"


@router.post("/ocr-preview")
async def preview_pdf(
    request: Request,
    services: ServicesDep,
    filename: Annotated[str, Query(min_length=1, max_length=255)],
    first_page: Annotated[int, Query(alias="firstPage", ge=1)] = 1,
    last_page: Annotated[int | None, Query(alias="lastPage", ge=1)] = None,
) -> PdfPreview:
    require_local_client(request, _PREVIEW_LOCAL_ONLY)
    async with _receive_upload(request, services) as (target, size, digest):
        return await run_in_threadpool(
            services.document_service.preview_pdf, target, filename, size, digest, first_page, last_page
        )


@router.post("/ocr-preview/commit", status_code=201)
def import_preview(body: PdfPreviewCommit, request: Request, services: ServicesDep) -> DocumentDetail:
    require_local_client(request, _PREVIEW_LOCAL_ONLY)
    return services.document_service.import_preview(body)


@router.post("/markdown-preview")
async def preview_markdown(
    request: Request,
    services: ServicesDep,
    filename: Annotated[str, Query(min_length=1, max_length=255)],
) -> MarkdownPreview:
    require_local_client(request, _MARKDOWN_LOCAL_ONLY)
    async with _receive_upload(request, services) as (target, size, digest):
        return await run_in_threadpool(services.document_service.preview_markdown, target, filename, size, digest)


@router.post("/markdown-preview/refresh")
def refresh_markdown(body: MarkdownPreviewInput, request: Request, services: ServicesDep) -> MarkdownReadingPreview:
    require_local_client(request, _MARKDOWN_LOCAL_ONLY)
    return services.document_service.refresh_markdown(body)


@router.post("/{document_id}/markdown-preview")
def preview_saved_markdown(document_id: DocumentId, request: Request, services: ServicesDep) -> MarkdownPreview:
    require_local_client(request, _MARKDOWN_LOCAL_ONLY)
    return services.document_service.preview_saved_markdown(document_id)


@router.post("/markdown-preview/commit", status_code=201)
def import_markdown(body: MarkdownPreviewInput, request: Request, services: ServicesDep) -> DocumentDetail:
    require_local_client(request, _MARKDOWN_LOCAL_ONLY)
    return services.document_service.import_markdown(body)


@router.post("/text", status_code=201)
def paste_text(body: PasteTextRequest, services: ServicesDep) -> DocumentDetail:
    return services.document_service.ingest_text(body.text, body.title, speech_marks=body.speech_marks)


def require_local_client(
    request: Request, message: str = "Web pages can only be imported from this computer for now."
) -> None:
    """Require loopback even if legacy network mode has authenticated a remote client."""
    host = request.client.host if request.client else ""
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        address = None
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped:
        address = address.ipv4_mapped
    if address is None or not address.is_loopback:
        raise ForbiddenError(message, code="local_only")


@router.post("/url", status_code=201)
async def import_web_page(body: WebPageRequest, request: Request, services: ServicesDep) -> DocumentDetail:
    require_local_client(request)
    return await run_in_threadpool(services.document_service.import_web_page, body.url)


@router.get("/{document_id}")
def get_document(document_id: DocumentId, services: ServicesDep) -> DocumentDetail:
    return services.document_repo.get(document_id)


@router.get("/{document_id}/sections/{section_index}")
def get_section(
    document_id: DocumentId, section_index: Annotated[int, Path(ge=0)], services: ServicesDep
) -> SectionContent:
    return services.document_repo.section(document_id, section_index)


@router.patch("/{document_id}/sections/{section_index}")
def update_section(
    document_id: DocumentId, section_index: Annotated[int, Path(ge=0)], body: SectionUpdate, services: ServicesDep
) -> DocumentDetail:
    title = body.title.strip() if body.title else None
    document = services.document_repo.update_section(document_id, section_index, title or None, body.start_segment)
    if body.start_segment is not None:
        services.styling.invalidate_analysis(document_id)
    return document


@router.get("/{document_id}/search")
def search_document(
    document_id: DocumentId, q: Annotated[str, Query(min_length=1, max_length=200)], services: ServicesDep
) -> SearchResults:
    return services.document_repo.search(document_id, q, MAX_SEARCH_HITS)


@router.get("/{document_id}/bookmarks")
def list_bookmarks(document_id: DocumentId, services: ServicesDep) -> list[BookmarkOut]:
    return services.bookmarks.list_for(document_id)


@router.post("/{document_id}/bookmarks", status_code=201)
def add_bookmark(document_id: DocumentId, body: BookmarkIn, services: ServicesDep) -> BookmarkOut:
    """Bookmark a sentence; bookmarking it again replaces its note."""
    return services.bookmarks.add(document_id, body)


@router.patch("/{document_id}/bookmarks/{bookmark_id}")
def update_bookmark(
    document_id: DocumentId, bookmark_id: BookmarkId, body: NoteUpdate, services: ServicesDep
) -> BookmarkOut:
    return services.bookmarks.update_note(document_id, bookmark_id, body.note)


@router.delete("/{document_id}/bookmarks/{bookmark_id}", status_code=204)
def delete_bookmark(document_id: DocumentId, bookmark_id: BookmarkId, services: ServicesDep) -> Response:
    services.bookmarks.delete(document_id, bookmark_id)
    return Response(status_code=204)


@router.put("/{document_id}/progress", status_code=204)
def save_progress(document_id: DocumentId, body: ProgressUpdate, services: ServicesDep) -> Response:
    services.document_repo.save_progress(document_id, body.segment_index, body.voice_id)
    return Response(status_code=204)


@router.delete("/{document_id}", status_code=204)
def delete_document(
    document_id: DocumentId,
    request: Request,
    services: ServicesDep,
    remove_download: Annotated[bool, Query(alias="removeDownload")] = False,
) -> Response:
    if remove_download:
        require_host(request, services)
    try:
        if remove_download:
            services.catalog.delete_library_copy(document_id)
        else:
            services.document_repo.delete(document_id)
        services.details.remove_cover(document_id)
    finally:
        services.storage.invalidate()
    return Response(status_code=204)
