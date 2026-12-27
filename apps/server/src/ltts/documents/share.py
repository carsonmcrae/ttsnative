# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Import a document received from the installed web app's share target.

Scope: Stream one browser multipart document into the standard disk-backed importer.
Does NOT belong: Browser-origin validation, pairing, or the importer's format checks.
"""

from __future__ import annotations

import re
from collections.abc import AsyncIterator
from email import policy
from email.message import Message
from email.parser import BytesParser

from fastapi import APIRouter, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import RedirectResponse
from starlette.requests import ClientDisconnect

from ltts.common import save_upload_stream
from ltts.container import ServicesDep
from ltts.documents.router import upload_target
from ltts.errors import AppError
from ltts.lan.policy import SHARE_PATH

router = APIRouter()
_HEADER_BYTES = 64 * 1024
_HEADER_END = b"\r\n\r\n"
_BOUNDARY_CHARS = re.compile(r"[0-9A-Za-z'()+_,./:=? -]{1,70}", re.ASCII)
_PROCESSING_ERRORS = frozenset(
    {
        "archive_limits",
        "document_limit",
        "extraction_timeout",
        "ocr_page_limit",
        "ocr_timeout",
        "original_storage_limit",
        "page_limit",
        "resource_limit",
        "text_limit",
    }
)


class _InvalidShareError(ValueError):
    """Malformed data or something other than a single browser-selected document."""


def _boundary(content_type: str) -> bytes:
    if not content_type or any(char in content_type for char in "\r\n"):
        raise _InvalidShareError
    form = Message(policy=policy.HTTP)
    form["Content-Type"] = content_type
    boundary = form.get_boundary() or ""
    if form.get_content_type() != "multipart/form-data" or not _BOUNDARY_CHARS.fullmatch(boundary):
        raise _InvalidShareError
    return b"--" + boundary.encode("ascii")


async def _file_header(chunks: AsyncIterator[bytes], marker: bytes) -> tuple[str, bytes]:
    buffer = b""
    async for chunk in chunks:
        buffer += chunk
        header, found, body = buffer.partition(_HEADER_END)
        if len(header) > _HEADER_BYTES:
            raise _InvalidShareError
        if found:
            break
    else:
        raise _InvalidShareError
    opening, separator, fields = header.partition(b"\r\n")
    if not separator or opening != marker:
        raise _InvalidShareError
    part = BytesParser(policy=policy.HTTP).parsebytes(fields + _HEADER_END, headersonly=True)
    filename = part.get_filename()
    if (
        part.get_content_disposition() != "form-data"
        or part.get_param("name", header="content-disposition") != "document"
        or not filename
        or len(filename) > 255
        or part.get("Content-Transfer-Encoding", "binary").lower() not in {"binary", "8bit"}
    ):
        raise _InvalidShareError
    return filename, body


async def _validate_trailer(chunks: AsyncIterator[bytes], trailer: bytes) -> None:
    async for chunk in chunks:
        if len(trailer) + len(chunk) > 2:
            raise _InvalidShareError
        trailer += chunk
    if trailer not in {b"", b"\r\n"}:
        raise _InvalidShareError


async def _file_body(chunks: AsyncIterator[bytes], marker: bytes, buffer: bytes) -> AsyncIterator[bytes]:
    delimiter = b"\r\n" + marker
    matchable = re.compile(re.escape(delimiter) + rb"(--|\r\n)")
    keep = len(delimiter) + 2
    while True:
        match = matchable.search(buffer)
        if match is not None:
            if match[1] != b"--":
                raise _InvalidShareError  # More than one part.
            yield buffer[: match.start()]
            await _validate_trailer(chunks, buffer[match.end() :])
            return
        if len(buffer) > keep:
            yield buffer[:-keep]
            buffer = buffer[-keep:]
        try:
            buffer += await anext(chunks)
        except StopAsyncIteration:
            raise _InvalidShareError from None


@router.post(SHARE_PATH, include_in_schema=False)
async def import_share(request: Request, services: ServicesDep) -> RedirectResponse:
    target = upload_target(services)
    try:
        marker = _boundary(request.headers.get("content-type", ""))
        chunks = request.stream()
        name, buffer = await _file_header(chunks, marker)
        size, digest = await save_upload_stream(
            _file_body(chunks, marker, buffer), target, reserve_mb=services.settings.min_free_disk_mb
        )
        if not size:
            raise _InvalidShareError
        doc = await run_in_threadpool(services.document_service.ingest_file, target, name, size, digest)
        location = f"/read/{doc.id}"
    except (_InvalidShareError, ClientDisconnect):
        location = f"{SHARE_PATH}?reason=file"
    except AppError as exc:
        reason = {
            "insufficient_disk_space": "disk",
            **dict.fromkeys(_PROCESSING_ERRORS, "processing"),
        }.get(exc.code, "upload")
        location = f"{SHARE_PATH}?reason={reason}"
    except OSError:
        location = f"{SHARE_PATH}?reason=upload"
    finally:
        target.unlink(missing_ok=True)
    return RedirectResponse(location, status_code=303)
