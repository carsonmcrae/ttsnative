# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Describe saved voice profiles in the shared narrator catalog.

Scope: Profile availability, origin, credits and a description of which files a profile keeps.
Does NOT belong: Database access, audio generation or voice file sharing.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import TYPE_CHECKING

from ltts.engines.base import VoiceInfo
from ltts.engines.credits import CLONED, DESIGNED

if TYPE_CHECKING:
    from ltts.voices.profiles import VoiceProfileOut

SHARED = "shared"
DEFAULT_STORAGE_COPY = "A trimmed copy of your reference recording (WAV). No model is trained or uploaded."
_STORES: dict[str, str] = {
    "quick": DEFAULT_STORAGE_COPY,
    "studio": "Your session recordings (FLAC) and the voice built from them. No model is trained or uploaded.",
    "tuned": (
        "Your session recordings (FLAC), the voice built from them and a small fine-tune of the model, "
        "trained on this computer. Nothing is uploaded."
    ),
    "shared": "A voice someone shared with you: its built voice and a short reference recording.",
    "designed": "The generated audition and its text, used locally to reproduce this voice.",
}


def storage_copy(source: str, kind: str, *, tuned: bool) -> str:
    if source == SHARED:
        return _STORES[SHARED]
    return _STORES["tuned" if tuned else kind]


def catalog_voices(profiles: list[VoiceProfileOut], engine_ready: Callable[[str], bool]) -> list[VoiceInfo]:
    ready = {engine_id: engine_ready(engine_id) for engine_id in {p.engine_id for p in profiles}}
    voices = []
    for profile in profiles:
        credit = DESIGNED if profile.kind == "designed" else CLONED
        voices.append(
            VoiceInfo(
                id=profile.voice_id,
                engine_id=profile.engine_id,
                name=profile.name,
                language="English",
                language_code="en",
                gender="unspecified",
                category="custom",
                description=_describe(profile),
                available=ready[profile.engine_id],
                credit=credit.short,
                attribution=credit.full,
            )
        )
    return voices


def _describe(profile: VoiceProfileOut) -> str:
    if profile.source == SHARED:
        return f"Shared {'studio ' if profile.kind == 'studio' else ''}voice, imported from a .ttsvoice file."
    if profile.kind == "studio":
        return f"Studio voice built from {max(profile.duration_s / 60, 1):.0f} min of recordings."
    if profile.kind == "designed":
        return "Synthetic voice created in Voice Designer."
    return f"Custom voice from a {profile.duration_s:.0f}s {profile.source}."
