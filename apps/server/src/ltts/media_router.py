# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Validate host imports and stream assigned audio to paired devices.

Scope: Route validation, bounded uploads and streaming through concurrent modifications.
Does NOT belong: Document assignment rules and WAV validation.
"""

import os
import re
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated, BinaryIO

import anyio
from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from starlette.types import Receive, Scope, Send

from ltts.common import MAX_RIFF_WAVE_BYTES, ensure_free_space, new_id, save_request_body
from ltts.container import ServicesDep
from ltts.errors import AppError, PayloadTooLargeError
from ltts.media_store import (
    AssignmentIn,
    AssignmentOut,
    MediaId,
    MediaOptions,
    MediaOut,
    MediaStore,
    checked_text,
    managed_dir,
)
from ltts.media_wav import MediaKind, canonicalize
from ltts.storage_router import require_host

router = APIRouter(prefix="/api", tags=["imported-media"])
HOST = [Depends(require_host)]


def media_store(services: ServicesDep) -> MediaStore:
    return MediaStore(services.db, managed_dir(services.settings, "media", "imports"))


Store = Annotated[MediaStore, Depends(media_store)]


class AudioResponse(FileResponse):
    """Keep an open handle across concurrent replace/remove, including range requests and disconnects."""

    def __init__(self, file: BinaryIO, digest: str, store: MediaStore):
        super().__init__(
            store.path(digest),
            media_type="audio/wav",
            stat_result=os.fstat(file.fileno()),
            headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
        )
        self.file = file
        self.digest = digest
        self.store = store

    @asynccontextmanager
    async def _open_file(self) -> AsyncIterator[anyio.AsyncFile[bytes]]:
        yield anyio.wrap_file(self.file)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        try:
            # Always serve the already-checked handle, even on ASGI servers supporting pathsend.
            await super().__call__({**scope, "extensions": {}}, receive, send)
        finally:
            with anyio.CancelScope(shield=True):
                await run_in_threadpool(self.file.close)
                await run_in_threadpool(self.store.collect, self.digest)


def audio(store: MediaStore, item: str, doc: str | None = None) -> AudioResponse:
    file, _, digest = store.open_audio(item, doc)
    return AudioResponse(file, digest, store)


@router.get("/media", dependencies=HOST)
def list_media(store: Store) -> list[MediaOut]:
    return store.list_items()


async def _upload(
    request: Request, services: ServicesDep, store: Store, kind: MediaKind, name: str, existing: str | None = None
) -> MediaOut:
    declared = request.headers.get("content-length", "")
    if not re.fullmatch(r"\d{1,19}", declared, re.ASCII):
        raise AppError("Choose a WAV file with a known size.", code="audio_length_required")
    size = int(declared)
    if size > MAX_RIFF_WAVE_BYTES:
        raise PayloadTooLargeError(
            "This file exceeds the size limit for a standard WAV (4 GiB).", details={"limitBytes": MAX_RIFF_WAVE_BYTES}
        )
    scratch = managed_dir(services.settings, "tmp")
    source = scratch / (new_id() + ".upload")
    output = scratch / (new_id() + ".tmp")
    reserve = services.settings.min_free_disk_mb
    await run_in_threadpool(ensure_free_space, scratch, 2 * size, reserve)
    received, _ = await save_request_body(request, source, size)
    try:
        await run_in_threadpool(ensure_free_space, scratch, received, reserve)
        info = await run_in_threadpool(canonicalize, source, output)
        item = await run_in_threadpool(store.put_audio, output, info, kind, name, existing)
        await run_in_threadpool(services.storage.invalidate)
        return item
    finally:
        source.unlink(missing_ok=True)
        output.unlink(missing_ok=True)


@router.post("/media", dependencies=HOST, status_code=201)
async def import_media(
    request: Request,
    services: ServicesDep,
    store: Store,
    kind: MediaKind,
    name: Annotated[str, Query(min_length=1, max_length=100)],
) -> MediaOut:
    try:
        label = checked_text(name.strip())
    except ValueError as exc:
        raise AppError("Give the imported audio a visible name.") from exc
    return await _upload(request, services, store, kind, label)


@router.put("/media/{media_id}/audio", dependencies=HOST)
async def replace_media(media_id: MediaId, request: Request, services: ServicesDep, store: Store) -> MediaOut:
    item = await run_in_threadpool(store.get, media_id)
    return await _upload(request, services, store, item.kind, item.name, media_id)


@router.patch("/media/{media_id}", dependencies=HOST)
def edit_media(media_id: MediaId, body: MediaOptions, store: Store) -> MediaOut:
    return store.edit(media_id, body)


@router.delete("/media/{media_id}", dependencies=HOST, status_code=204)
def remove_media(media_id: MediaId, store: Store, services: ServicesDep) -> Response:
    store.remove(media_id)
    services.storage.invalidate()
    return Response(status_code=204)


@router.get("/media/{media_id}/audio", dependencies=HOST, response_class=FileResponse)
def preview_media(media_id: MediaId, store: Store) -> FileResponse:
    return audio(store, media_id)


@router.get("/documents/{document_id}/media")
def document_media(document_id: MediaId, store: Store) -> list[AssignmentOut]:
    return store.assignments(document_id)


@router.put("/documents/{document_id}/media", dependencies=HOST)
def assign_media(document_id: MediaId, body: AssignmentIn, store: Store) -> list[AssignmentOut]:
    return store.assign(document_id, body)


@router.get("/documents/{document_id}/media/{media_id}/audio", response_class=FileResponse)
def document_audio(document_id: MediaId, media_id: MediaId, store: Store) -> FileResponse:
    return audio(store, media_id, document_id)
