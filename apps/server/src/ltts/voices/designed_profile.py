# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Stage the files and metadata of a saved synthetic voice.

Scope: Keep a complete audition and its matching text for local narration with the same voice.
Does NOT belong: Publication of the staged files, profile database transactions or inference.
"""

from __future__ import annotations

import shutil
from pathlib import Path

from ltts.audio import read_audio
from ltts.engines.base import DESIGNER_ENGINE
from ltts.voices.quality import analyze


def stage_designed_reference(reference: Path, output: Path, transcript: str) -> dict[str, object]:
    samples, rate = read_audio(reference)
    quality = analyze(samples, rate)
    conditioning = output.with_suffix(".txt")
    shutil.copyfile(reference, output)
    conditioning.write_text(transcript, encoding="utf-8")
    return {
        "engine_id": DESIGNER_ENGINE,
        "duration_s": round(len(samples) / rate, 2),
        "sample_rate": rate,
        "quality_json": quality.model_dump_json(by_alias=True),
        "consent_statement": "",
        "consented_at": "",
        "source": "designed",
        "kind": "designed",
        "delivery": "natural",
        "voice_file": conditioning.name,
    }
