# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Expose versioned edits, private comments and local document downloads.

Scope: Normal reader APIs and generated/immutable downloads; all content remains on this server.
Does NOT belong: OAuth credentials, automatic publishing or audiobook jobs.
"""

from typing import Annotated, Literal

from fastapi import APIRouter, Query, Request, Response
from fastapi.responses import StreamingResponse
from pydantic import Field
from starlette.types import Receive, Scope, Send

from ltts.common import ApiModel
from ltts.container import ServicesDep
from ltts.documents import comments, revisions
from ltts.documents.document_export import TYPES, render
from ltts.documents.edit_models import CommentIn, CommentOut, CommentText, EditorState, EditRequest, RestoreRequest
from ltts.documents.originals import SourceReader, source_chunks, source_extension
from ltts.documents.router import DocumentId, require_local_client
from ltts.errors import ConflictError
from ltts.exports.document_history import record_document_export
from ltts.storage_router import local_peer

router = APIRouter(prefix="/api/documents", tags=["document editing"])


@router.get("/{document_id}/editor")
def get_editor(document_id: DocumentId, services: ServicesDep) -> EditorState:
    return revisions.state(services.db, document_id)


def _edit_limit(request: Request, services: ServicesDep) -> int | None:
    # Local revisions are already bounded per request. Don't reject a confirmed book on every edit.
    if local_peer(request, services) and not services.lan.serving(request.scope):
        return None
    return services.settings.max_text_chars


@router.post("/{document_id}/edits")
def save_edit(request: Request, document_id: DocumentId, body: EditRequest, services: ServicesDep) -> EditorState:
    revisions.apply(services.db, document_id, body, _edit_limit(request, services))
    services.styling.invalidate_analysis(document_id)
    services.storage.invalidate()
    return get_editor(document_id, services)


@router.post("/{document_id}/edits/restore")
def restore_edit(request: Request, document_id: DocumentId, body: RestoreRequest, services: ServicesDep) -> EditorState:
    revisions.restore(services.db, document_id, body, _edit_limit(request, services))
    services.styling.invalidate_analysis(document_id)
    services.storage.invalidate()
    return get_editor(document_id, services)


@router.get("/{document_id}/comments")
def get_comments(document_id: DocumentId, services: ServicesDep) -> list[CommentOut]:
    return comments.list_for(services.db, document_id)


@router.post("/{document_id}/comments", status_code=201)
def add_comment(document_id: DocumentId, body: CommentIn, services: ServicesDep) -> CommentOut:
    return comments.create(services.db, document_id, body)


@router.patch("/{document_id}/comments/{comment_id}")
def change_comment(
    document_id: DocumentId, comment_id: DocumentId, body: CommentText, services: ServicesDep
) -> CommentOut:
    return comments.update(services.db, document_id, comment_id, body)


@router.delete("/{document_id}/comments/{comment_id}", status_code=204)
def remove_comment(document_id: DocumentId, comment_id: DocumentId, services: ServicesDep) -> Response:
    comments.delete(services.db, document_id, comment_id)
    return Response(status_code=204)


class OriginalResponse(StreamingResponse):
    """Release the SQLite read snapshot even if a download disconnects mid-stream."""

    def __init__(self, reader: SourceReader, extension: str):
        self.reader = reader
        super().__init__(
            reader.read(),
            media_type="application/octet-stream",
            headers={
                "Content-Disposition": f'attachment; filename="original.{extension}"',
                "Content-Length": str(reader.size),
                "Cache-Control": "no-store",
            },
        )

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        try:
            await super().__call__(scope, receive, send)
        finally:
            self.reader.close()


class DocumentDownloadQuery(ApiModel):
    format: Literal["source", "docx", "txt", "md", "html"] = "docx"
    version: int | None = Field(default=None, ge=0)
    include_comments: bool = False
    preview: bool = Field(default=False, description="Prepare HTML for printing without recording a download.")


@router.get("/{document_id}/document-export", response_class=Response)
def download_document(
    document_id: DocumentId,
    services: ServicesDep,
    request: Request,
    query: Annotated[DocumentDownloadQuery, Query()],
) -> Response:
    fmt = query.format
    if query.preview and fmt != "html":
        raise ConflictError("Choose HTML to preview for printing.", code="preview_format")
    if query.include_comments:
        require_local_client(request, "Export private comments on the computer running TTSNative.")
        if fmt != "docx":
            raise ConflictError("Choose Word to include native comments.", code="comment_format")
    if fmt == "source":
        if query.version is not None:
            raise ConflictError("The imported source file has no edited versions.", code="source_version")
        doc = services.document_repo.summary(document_id)
        source = source_chunks(services.db, document_id)
        record_document_export(services.db, document_id, "original")
        return OriginalResponse(source, source_extension(doc.file_type))
    data = render(services.db, document_id, fmt, query.version, include_comments=query.include_comments)
    if not query.preview:
        record_document_export(services.db, document_id, "markdown" if fmt == "md" else fmt)
    return Response(
        data,
        media_type=TYPES[fmt],
        headers={
            "Content-Disposition": f'attachment; filename="document.{fmt}"',
            "Cache-Control": "no-store",
        },
    )
