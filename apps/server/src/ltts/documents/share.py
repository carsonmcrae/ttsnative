# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Import a document received from the installed web app's share target.

Scope: Read one bounded multipart file and send it through the standard extractor.
Does NOT belong: Browser-origin validation, pairing, or the importer's format checks.
"""

from __future__ import annotations

import hashlib
from email import policy
from email.parser import BytesParser

from fastapi import APIRouter, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import RedirectResponse
from starlette.requests import ClientDisconnect

from ltts.container import Services, ServicesDep
from ltts.documents.router import upload_target
from ltts.errors import AppError
from ltts.lan.policy import SHARE_PATH

router = APIRouter()


def _file(content_type: str, body: bytes, cap: int) -> tuple[str, bytes] | None:
    if not content_type.startswith("multipart/form-data;") or any(char in content_type for char in "\r\n"):
        return None
    form = BytesParser(policy=policy.HTTP).parsebytes(
        b"Content-Type: " + content_type.encode("latin-1") + b"\r\n\r\n" + body
    )
    parts = list(form.iter_parts())
    if len(parts) != 1:
        return None
    part = parts[0]
    filename = part.get_filename()
    payload = part.get_payload(decode=True)
    if (
        part.get_param("name", header="content-disposition") != "document"
        or not filename
        or len(filename) > 255
        or not isinstance(payload, bytes)
        or not 0 < len(payload) <= cap
    ):
        return None
    return filename, payload


def _store(services: Services, content_type: str, body: bytes) -> str:
    file = _file(content_type, body, services.settings.max_upload_bytes)
    if file is None:
        return f"{SHARE_PATH}?reason=file"
    name, data = file
    try:
        target = upload_target(services)
        try:
            target.write_bytes(data)
            doc = services.document_service.ingest_file(target, name, len(data), hashlib.sha256(data).hexdigest())
        finally:
            target.unlink(missing_ok=True)
    except (AppError, OSError):
        return f"{SHARE_PATH}?reason=upload"
    return f"/read/{doc.id}"


@router.post(SHARE_PATH, include_in_schema=False)
async def import_share(request: Request, services: ServicesDep) -> RedirectResponse:
    try:
        body = await request.body()
    except ClientDisconnect:
        return RedirectResponse(f"{SHARE_PATH}?reason=file", status_code=303)
    target = await run_in_threadpool(_store, services, request.headers.get("content-type", ""), body)
    return RedirectResponse(target, status_code=303)
