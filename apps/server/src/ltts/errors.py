# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Typed application errors and their translation into safe JSON responses.

Scope: The ``AppError`` hierarchy (stable machine-readable ``code`` + human message + HTTP status)
and FastAPI exception handlers that never leak stack traces or internal paths to clients, and log
unexpected errors without their messages (which can quote document text).
Does NOT belong: Logging configuration (``logging_setup``) or domain logic.
"""

from __future__ import annotations

import logging
import traceback
from collections.abc import Mapping
from typing import Any
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from ltts.error_log import store_reference

log = logging.getLogger("ltts.errors")


class AppError(Exception):
    """Base class: every expected failure carries a stable code and a user-facing message."""

    status_code = 400
    code = "bad_request"
    headers: dict[str, str] | None = None  # extra response headers, such as Retry-After on a 429

    def __init__(
        self,
        message: str,
        *,
        code: str | None = None,
        details: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
    ):
        super().__init__(message)
        self.message = message
        if code:
            self.code = code
        self.details = details or {}
        if headers:
            self.headers = headers


class NotFoundError(AppError):
    status_code = 404
    code = "not_found"


class ConflictError(AppError):
    status_code = 409
    code = "conflict"


class PayloadTooLargeError(AppError):
    status_code = 413
    code = "payload_too_large"


class UnsupportedDocumentError(AppError):
    status_code = 415
    code = "unsupported_document"


class DocumentExtractionError(AppError):
    status_code = 422
    code = "extraction_failed"


class BusyError(AppError):
    status_code = 429
    code = "busy"


class InsufficientStorageError(AppError):
    status_code = 507
    code = "insufficient_disk_space"


class EngineUnavailableError(AppError):
    status_code = 503
    code = "engine_unavailable"


class SynthesisError(AppError):
    status_code = 500
    code = "synthesis_failed"


class ForbiddenError(AppError):
    status_code = 403
    code = "forbidden"


BODY_TOO_LARGE = "body_too_large"  # request-state key: the security middleware cut the body off at this many bytes


def _body(code: str, message: str, details: dict[str, Any] | None = None) -> dict[str, Any]:
    return {"error": {"code": code, "message": message, "details": details or {}}}


def _failure_headers(code: str, status: int, headers: Mapping[str, str] | None = None) -> dict[str, str]:
    reference = f"TTS-{uuid4().hex[:16]}"
    log.warning("request failed id=%s code=%s status=%s", reference, code, status)
    return {**(headers or {}), "X-Error-ID": reference}


async def _record_server_failure(request: Request, reference: str, code: str) -> None:
    settings = request.app.state.services.settings
    await store_reference(request, settings, reference, "server", code)


def _cut_off(request: Request) -> int:
    """How many bytes the security middleware allowed before it stopped reading this body, or 0."""
    return int(request.scope.get("state", {}).get(BODY_TOO_LARGE) or 0)


def _too_large(cut_at: int) -> JSONResponse:
    """A 413 that says so, rather than "something went wrong" or "couldn't parse the body"."""
    limit = cut_at // (1024 * 1024)
    size = f"{limit} MB" if limit else f"{cut_at} bytes"
    return JSONResponse(
        _body("payload_too_large", f"The request is larger than the {size} limit.", {"limitBytes": cut_at}),
        status_code=413,
        headers=_failure_headers("payload_too_large", 413),
    )


def safe_traceback(exc: BaseException) -> str:
    """Record frame locations without exception values, source lines or local variables."""
    return "\n".join(
        f"{frame.filename}:{frame.lineno} in {frame.name}" for frame in traceback.extract_tb(exc.__traceback__)
    )


def install_error_handlers(app: FastAPI) -> None:
    """Register handlers so every error response has the same safe shape."""

    @app.exception_handler(AppError)
    async def _app_error(request: Request, exc: AppError) -> JSONResponse:
        headers = _failure_headers(exc.code, exc.status_code, exc.headers)
        if exc.status_code >= 500:
            diagnostics = {"engine_timeout", "chatterbox_cuda_load_timeout", "chatterbox_cuda_synthesize_timeout"}
            code = exc.code if exc.code in diagnostics else f"http_{exc.status_code}"
            await _record_server_failure(request, headers["X-Error-ID"], code)
        return JSONResponse(
            _body(exc.code, exc.message, exc.details),
            status_code=exc.status_code,
            headers=headers,
        )

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError) -> JSONResponse:
        fields = [".".join(str(p) for p in err.get("loc", ())) for err in exc.errors()]
        return JSONResponse(
            _body("invalid_request", "Some request fields were missing or invalid.", {"fields": fields}),
            status_code=422,
            headers=_failure_headers("invalid_request", 422),
        )

    @app.exception_handler(StarletteHTTPException)
    async def _http(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        if cut_at := _cut_off(request):  # FastAPI reports a body it couldn't read as a plain 400
            return _too_large(cut_at)
        message = exc.detail if isinstance(exc.detail, str) else "Request failed."
        headers = _failure_headers("http_error", exc.status_code, exc.headers)
        if exc.status_code >= 500:
            await _record_server_failure(request, headers["X-Error-ID"], f"http_{exc.status_code}")
        return JSONResponse(
            _body("http_error", message),
            status_code=exc.status_code,
            headers=headers,
        )

    @app.exception_handler(Exception)
    async def _unexpected(request: Request, exc: Exception) -> JSONResponse:
        reference = f"TTS-{uuid4().hex[:16]}"
        await _record_server_failure(request, reference, "internal_error")
        # Where it failed, without the exception's message, which can quote document text.
        where = safe_traceback(exc)
        log.error(
            "unhandled error %s id=%s\n%s",
            type(exc).__name__,
            reference,
            where,
            extra={"path": request.url.path, "error_type": type(exc).__name__},
        )
        return JSONResponse(
            _body("internal_error", "Something went wrong on the local server. Check the terminal log."),
            status_code=500,
            headers={"X-Error-ID": reference},
        )
