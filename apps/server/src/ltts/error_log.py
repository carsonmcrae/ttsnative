# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Persist bounded, allowlisted error references on the local computer.

Scope: Validation and rotation of safe reference records.
Does NOT belong: Request URLs, exception messages or user content.
"""

from __future__ import annotations

import logging
import re
from datetime import UTC, datetime
from pathlib import Path
from threading import Lock
from typing import Literal

from anyio import to_thread
from fastapi import Request
from pydantic import BaseModel, ConfigDict, Field, field_validator

from ltts import __version__
from ltts.config import Settings

log = logging.getLogger("ltts.error_log")
CLIENT_REFERENCE_ROUTE = "/system/error-references"
MAX_REFERENCE_BODY = 512
_LOCK = Lock()
_MAX_SIZE = 128 * 1024
_VERSION = re.compile(r"\d{1,6}\.\d{1,6}\.\d{1,6}(?:-dev\.\d{1,8})?(?=$|[-+])", re.ASCII)
_CLIENT_CODES = frozenset({
    "audio_asset_load", "audiobookshelf_upload_failed", "install_failed", "invalid_response",
    "local_language_unavailable", "local_unsupported", "microphone_busy", "microphone_denied",
    "microphone_device", "microphone_disconnected", "microphone_empty", "microphone_insecure",
    "microphone_list", "microphone_no-device", "microphone_start", "microphone_unknown",
    "microphone_unsupported", "music_playback_failed", "network_error", "playback_error",
    "playback_failed", "recognition_failed", "recognizer_start", "sfx_playback_failed",
    "transcription_failed", "uncaught_error", "unhandled_rejection", "unexpected",
    "update_check_failed", "voice_generation_stopped",
})  # fmt: skip


class ClientErrorReference(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    id: str = Field(min_length=20, max_length=20, pattern=r"^TTS-[0-9a-f]{16}$")
    source: Literal["http", "query", "mutation", "page", "runtime", "dictation"]
    code: str = Field(max_length=40)

    @field_validator("code")
    @classmethod
    def _safe_code(cls, value: str) -> str:
        if value in _CLIENT_CODES or re.fullmatch(r"http_[1-5]\d{2}", value, re.ASCII):
            return value
        raise ValueError("Unknown error reference code")


def _contains_reference(path: Path, marker: bytes) -> bool:
    try:
        with path.open("rb") as handle:
            size = handle.seek(0, 2)
            handle.seek(max(0, size - _MAX_SIZE))
            return marker in handle.read(_MAX_SIZE)
    except FileNotFoundError:
        return False


def append_reference(settings: Settings, reference: str, source: str, code: str) -> bool:
    """Append one record from a validated browser report or a server-generated status."""
    directory = settings.error_log_dir or settings.resolved_data_dir / "logs"
    path = directory / "error-references.log"
    previous = directory / "error-references.previous.log"
    build = _VERSION.match(settings.build_version or __version__)
    version = build[0] if build is not None else "dev"
    timestamp = datetime.now(UTC).isoformat(timespec="seconds")
    line = f"{timestamp} id={reference} source={source} code={code} version={version}\n".encode("ascii")
    try:
        with _LOCK:
            directory.mkdir(parents=True, exist_ok=True)
            # Server IDs are minted once before the response. Only client delivery can replay them.
            if source != "server":
                marker = f" id={reference} ".encode("ascii")
                if _contains_reference(path, marker) or _contains_reference(previous, marker):
                    return True
            if path.exists() and path.stat().st_size + len(line) > _MAX_SIZE:
                path.replace(previous)
            with path.open("ab") as handle:
                handle.write(line)
    except OSError:
        log.warning("could not write the local error reference log id=%s", reference)
        return False
    return True


async def store_reference(request: Request, settings: Settings, reference: str, source: str, code: str) -> bool:
    # Journal writers wait for their own worker slot, leaving the normal API pool available.
    return await to_thread.run_sync(
        append_reference, settings, reference, source, code, limiter=request.app.state.error_reference_io
    )
