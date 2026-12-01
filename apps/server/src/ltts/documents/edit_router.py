# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Expose versioned edits, private comments and local document downloads.

Scope: Normal reader APIs and generated/immutable downloads; all content remains on this server.
Does NOT belong: OAuth credentials, automatic publishing or audiobook jobs.
"""

from typing import Annotated, Literal

from fastapi import APIRouter, Query, Request, Response
from fastapi.responses import StreamingResponse
from starlette.types import Receive, Scope, Send

from ltts.container import ServicesDep
from ltts.documents import comments, revisions
from ltts.documents.document_export import TYPES, render
from ltts.documents.edit_models import CommentIn, CommentOut, CommentText, EditorState, EditRequest, RestoreRequest
from ltts.documents.originals import SourceReader, source_chunks
from ltts.documents.router import DocumentId, require_local_client
from ltts.errors import ConflictError

router = APIRouter(prefix="/api/documents", tags=["document editing"])


@router.get("/{document_id}/editor")
def get_editor(document_id: DocumentId, services: ServicesDep) -> EditorState:
    return revisions.state(services.db, document_id)


@router.post("/{document_id}/edits")
def save_edit(document_id: DocumentId, body: EditRequest, services: ServicesDep) -> EditorState:
    revisions.apply(services.db, document_id, body, services.settings.max_text_chars)
    services.styling.invalidate_analysis(document_id)
    return get_editor(document_id, services)


@router.post("/{document_id}/edits/restore")
def restore_edit(document_id: DocumentId, body: RestoreRequest, services: ServicesDep) -> EditorState:
    revisions.restore(services.db, document_id, body, services.settings.max_text_chars)
    services.styling.invalidate_analysis(document_id)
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


@router.get("/{document_id}/document-export", response_class=Response)
def download_document(
    document_id: DocumentId,
    services: ServicesDep,
    request: Request,
    fmt: Annotated[Literal["source", "docx", "txt", "md", "html"], Query(alias="format")] = "docx",
    version: Annotated[int | None, Query(ge=0)] = None,
    include_comments: Annotated[bool, Query(alias="includeComments")] = False,
) -> Response:
    if include_comments:
        require_local_client(request, "Export private comments on the computer running TTSNative.")
        if fmt != "docx":
            raise ConflictError("Choose Word to include native comments.", code="comment_format")
    if fmt == "source":
        if version is not None:
            raise ConflictError("The imported source file has no edited versions.", code="source_version")
        doc = services.document_repo.summary(document_id)
        ext = "txt" if doc.file_type == "paste" else doc.file_type
        return OriginalResponse(source_chunks(services.db, document_id), ext)
    data = render(services.db, document_id, fmt, version, include_comments=include_comments)
    return Response(
        data,
        media_type=TYPES[fmt],
        headers={
            "Content-Disposition": f'attachment; filename="document.{fmt}"',
            "Cache-Control": "no-store",
        },
    )
