# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Read an uploaded voice recording, refusing files the app can't use.

Scope: The container, channel, sample rate and length checks shared by quick voices, sessions and sharing.
Does NOT belong: Judging how good a recording sounds (``quality.py``) or storing it (``profiles.py``).
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import soundfile as sf

from ltts.audio import read_audio
from ltts.errors import AppError, UnsupportedDocumentError

_FORMATS = {"WAV", "FLAC", "OGG"}


class ReferenceQualityError(AppError):
    status_code = 422
    code = "reference_quality"


def decode_recording(path: Path, max_seconds: float) -> tuple[np.ndarray, int]:
    """Read an uploaded recording after checking its container, channels, rate and length."""
    try:
        info = sf.info(str(path))
    except (sf.LibsndfileError, RuntimeError) as exc:
        raise UnsupportedDocumentError(
            "That audio file couldn't be read. Use WAV, FLAC or OGG (the app converts other formats for you).",
            code="unsupported_audio",
        ) from exc
    if info.format not in _FORMATS or info.channels > 2 or not 16_000 <= info.samplerate <= 48_000:
        raise UnsupportedDocumentError("Use a mono or stereo WAV/FLAC/OGG at 16–48 kHz.", code="unsupported_audio")
    if info.frames / info.samplerate > max_seconds:
        raise ReferenceQualityError(
            f"The recording is longer than {max_seconds:.0f} seconds. Use a shorter recording.",
            code="too_long",
        )
    return read_audio(path)
