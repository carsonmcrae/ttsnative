# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Validate a bounded integer PCM WAV and keep its audio.

Scope: Check RIFF chunks, encoding and length, discard ancillary metadata and hash sanitized audio.
Does NOT belong: Compressed formats, browser playback or document placement.
"""

import hashlib
import struct
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO, Literal

from ltts.common import MB
from ltts.errors import AppError

type MediaKind = Literal["music", "effect"]
MAX_MEDIA_BYTES = 24 * MB
MAX_SECONDS = {"music": 600, "effect": 60}
BLOCK = 64 * 1024


@dataclass(frozen=True)
class WavInfo:
    digest: str
    size: int
    seconds: float


def _invalid() -> AppError:
    return AppError("The WAV is damaged or incomplete. Export a fresh PCM WAV and try again.", code="invalid_audio")


def _chunks(audio: BinaryIO, size: int) -> Iterator[tuple[bytes, int]]:
    header = audio.read(12)
    if len(header) != 12 or header[:4] != b"RIFF" or header[8:] != b"WAVE":
        raise AppError("Choose an uncompressed 16-bit PCM WAV file.", code="unsupported_audio")
    if size != int.from_bytes(header[4:8], "little") + 8 or size > MAX_MEDIA_BYTES:
        raise _invalid()
    chunks = 0
    while audio.tell() < size:
        chunk = audio.read(8)
        chunks += 1
        if chunks > 256 or len(chunk) != 8:
            raise _invalid()
        name, count = struct.unpack("<4sI", chunk)
        end = audio.tell() + count + count % 2
        if end > size:
            raise _invalid()
        yield name, count
        audio.seek(end)


def _layout(audio: BinaryIO, size: int) -> tuple[bytes, int, int]:
    fmt = b""
    offset = length = 0
    for name, count in _chunks(audio, size):
        if name == b"fmt ":
            if fmt or count not in (16, 18):
                raise AppError("Use standard 16-bit PCM WAV encoding.", code="unsupported_audio")
            fmt = audio.read(16)
        if name == b"data":
            if offset or not count:
                raise _invalid()
            offset, length = audio.tell(), count
    if not fmt or not offset:
        raise _invalid()
    return fmt, offset, length


def _seconds(fmt: bytes, length: int, kind: MediaKind) -> float:
    encoding, channels, rate, byte_rate, alignment, bits = struct.unpack("<HHIIHH", fmt)
    if encoding != 1 or bits != 16 or channels not in (1, 2) or not 8_000 <= rate <= 48_000:
        raise AppError("Use mono or stereo 16-bit PCM WAV at 8–48 kHz.", code="unsupported_audio")
    if alignment != channels * 2 or byte_rate != rate * alignment or length % alignment:
        raise _invalid()
    seconds = length / float(byte_rate)
    if seconds > MAX_SECONDS[kind]:
        raise AppError(f"{kind.title()} can be up to {MAX_SECONDS[kind]} seconds long.", code="audio_too_long")
    return seconds


def canonicalize(source: Path, output: Path, kind: MediaKind) -> WavInfo:
    """Bound all seeks by the real byte count. Skip ancillary chunks without interpreting their contents."""
    with source.open("rb") as audio:
        fmt, offset, length = _layout(audio, source.stat().st_size)
        seconds = _seconds(fmt, length, kind)
        audio.seek(offset)
        header = (
            struct.pack("<4sI8sI", b"RIFF", length + 36, b"WAVEfmt ", 16) + fmt + struct.pack("<4sI", b"data", length)
        )
        digest = hashlib.sha256(header)
        with output.open("xb") as dest:
            dest.write(header)
            remaining = length
            while remaining:
                block = audio.read(min(BLOCK, remaining))
                if not block:
                    raise _invalid()
                digest.update(block)
                dest.write(block)
                remaining -= len(block)
        return WavInfo(digest.hexdigest(), length + 44, seconds)
