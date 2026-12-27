# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Small shared primitives used across feature packages.

Scope: The camelCase API base model, identifier generation, UTC timestamps, disk-space checks,
streaming a request body to disk with disk-space and format checks, and the flag that keeps helper processes from
opening console windows on Windows.
Does NOT belong: Feature logic. Keep this module tiny; promote helpers only when two features need them.
"""

from __future__ import annotations

import errno
import hashlib
import shutil
import sys
import unicodedata
import uuid
from collections.abc import AsyncIterable
from contextlib import suppress
from datetime import UTC, datetime
from pathlib import Path
from typing import BinaryIO

from anyio import CancelScope, to_thread
from fastapi import Request
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

from ltts.errors import InsufficientStorageError, PayloadTooLargeError

MB = 1024 * 1024
# RIFF's 32-bit chunk size is a format limit independent of the HTTP upload threshold.
MAX_RIFF_WAVE_BYTES = (1 << 32) + 6  # 32-bit RIFF chunk size, word-aligned, plus its eight-byte header
ENGINE_ID_SEGMENT = r"[a-z]+(?:-[a-z]+)*"
VOICE_ID_SEGMENT = rf"{ENGINE_ID_SEGMENT}:[A-Za-z0-9_-]+"
VOICE_ID_PATTERN = rf"^{VOICE_ID_SEGMENT}$"
# CREATE_NO_WINDOW: helper processes (uv, the voice-cloning worker, nvidia-smi) never open a console
# window, which matters when the server itself runs windowless inside the desktop app.
NO_CONSOLE_WINDOW = 0x08000000 if sys.platform == "win32" else 0


def unsafe_endpoint_characters(address: str) -> bool:
    """Reject whitespace, controls, backslashes, queries and fragments before URL parsing."""
    return any(c.isspace() or ord(c) < 32 or c in "\x7f\\?#" for c in address)


class ApiModel(BaseModel):
    """Base for request/response bodies: snake_case in Python, camelCase on the wire."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, serialize_by_alias=True)


def new_id() -> str:
    return uuid.uuid4().hex


def utc_now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def plain_text(text: str) -> str:
    """Text without control or invisible formatting characters (such as ones that reverse its direction)."""
    return "".join(char for char in text if unicodedata.category(char) not in ("Cc", "Cf", "Co", "Cs")).strip()


def ensure_free_space(directory: Path, needed_bytes: int, reserve_mb: int) -> None:
    free = shutil.disk_usage(directory).free
    if free - needed_bytes < reserve_mb * MB:
        raise InsufficientStorageError(
            f"Not enough free disk space: {free // MB:,} MB free, about {needed_bytes // MB + reserve_mb:,} MB needed.",
            details={"freeBytes": free, "neededBytes": needed_bytes},
        )


def _discard(handle: BinaryIO, destination: Path) -> None:
    """Close and delete a partly written file."""
    with suppress(OSError):
        handle.close()
    destination.unlink(missing_ok=True)


def _write_upload_chunk(handle: BinaryIO, chunk: bytes, directory: Path, reserve_mb: int | None) -> None:
    if reserve_mb is not None:
        ensure_free_space(directory, len(chunk), reserve_mb)
    handle.write(chunk)


async def save_upload_stream(
    chunks: AsyncIterable[bytes], destination: Path, max_bytes: int | None = None, *, reserve_mb: int | None = None
) -> tuple[int, str]:
    """Stage an upload on disk, optionally enforcing a format limit and preserving the disk reserve.

    File operations run in worker threads, so a slow disk never stalls the event loop.
    """
    digest = hashlib.sha256()
    received = 0
    handle: BinaryIO | None = None
    try:
        with CancelScope(shield=True):
            opened: BinaryIO = await to_thread.run_sync(destination.open, "xb")
            handle = opened
        async for chunk in chunks:
            if not chunk:
                continue
            received += len(chunk)
            if max_bytes is not None and received > max_bytes:
                raise PayloadTooLargeError(
                    f"The file is larger than the {max_bytes // MB} MB limit.",
                    details={"limitBytes": max_bytes},
                )
            digest.update(chunk)
            await to_thread.run_sync(_write_upload_chunk, opened, chunk, destination.parent, reserve_mb)
        await to_thread.run_sync(opened.close)
    except BaseException as exc:
        # Any failure, including a request cancelled mid-upload, leaves no partial file behind.
        if handle is not None:
            with CancelScope(shield=True):
                await to_thread.run_sync(_discard, handle, destination)
        if isinstance(exc, OSError) and exc.errno in (errno.ENOSPC, errno.EDQUOT):
            raise InsufficientStorageError("There is not enough free disk space to save this file.") from exc
        raise
    return received, digest.hexdigest()


async def save_request_body(
    request: Request, destination: Path, max_bytes: int | None = None, *, reserve_mb: int | None = None
) -> tuple[int, str]:
    """Stream a raw upload, checking any available size hint before writing its first chunk."""
    if reserve_mb is not None:
        try:
            declared = max(0, int(request.headers.get("content-length", "0")))
        except ValueError:
            declared = 0
        await to_thread.run_sync(ensure_free_space, destination.parent, declared, reserve_mb)
    return await save_upload_stream(request.stream(), destination, max_bytes, reserve_mb=reserve_mb)
