# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Audio endpoints: per-segment narration audio and short voice previews.

Scope: Streams cached WAV files (with byte-range support) and their duration in a response header;
previews accept a short custom passage so voices can be compared on identical text and also expose a
direct GET URL for the cached clip (``X-Audio-Url``) because some browsers (WebKit) will not play
media from Blob URLs. Requests a client abandons release their queued synthesis work.
Does NOT belong: Synthesis logic (``service.py``).
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import ExitStack
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, Request
from fastapi.responses import FileResponse, Response
from pydantic import Field

from ltts.common import VOICE_ID_PATTERN, ApiModel
from ltts.container import ServicesDep
from ltts.documents.narration_rules import PACE_TRIGGERS, EmphasisSpans, NarrationRule, RuleEffects
from ltts.documents.router import DocumentId
from ltts.documents.styling import SegmentPlan
from ltts.errors import ConflictError, NotFoundError
from ltts.synthesis.cache import CachedAudio, consuming_audio
from ltts.synthesis.scheduler import PRIORITY_PLAYBACK, PRIORITY_PREFETCH, PRIORITY_PREVIEW
from ltts.synthesis.service import MAX_PREVIEW_CHARS, ClientGoneError

router = APIRouter(prefix="/api", tags=["audio"])

PREVIEW_TEXT = (
    "The lighthouse keeper climbed the spiral stairs, counting each step aloud. "
    "Somewhere below, the sea whispered against the rocks — patient, endless, and calm."
)
EMPHASIS_PREVIEW = "She never said she wanted to leave. I thought the other door was still open."
_EMPHASIS_WORDS = {"bold": ("never", "still"), "italic": ("leave", "other")}
_PREVIEW_BY_ENGINE = {
    "piper-ru": (
        "Смотритель маяка поднялся по винтовой лестнице, считая ступени вслух. Внизу море тихо шумело у скал."
    ),
}
VoiceId = Annotated[str, Query(min_length=3, max_length=120, pattern=VOICE_ID_PATTERN)]
Pace = Annotated[float, Query(ge=0.5, le=2.0)]


async def request_leases() -> AsyncIterator[ExitStack]:
    # FastAPI keeps an async-generator dependency open until the file response finishes.
    with consuming_audio() as stack:
        yield stack


RequestLeases = Annotated[ExitStack, Depends(request_leases)]


class PreviewRequest(ApiModel):
    text: str | None = Field(default=None, max_length=MAX_PREVIEW_CHARS)
    pace: float = Field(default=1.0, ge=0.5, le=2.0)


class NarrationRulePreview(ApiModel):
    rule: NarrationRule
    voice_id: str = Field(min_length=3, max_length=120, pattern=VOICE_ID_PATTERN)
    pace: float = Field(ge=0.5, le=2.0)
    original: bool = False


def _audio_response(audio: CachedAudio, words: str | None = None) -> FileResponse:
    return FileResponse(
        audio.path,
        media_type="audio/wav",
        headers={
            "X-Audio-Duration": f"{audio.duration_s:.3f}",
            "X-Audio-Url": f"/api/audio/{audio.key}",
            "Cache-Control": "no-store",
            **({"X-Word-Timings": words} if words else {}),
        },
    )


@router.get("/audio/{key}", response_class=FileResponse)
def cached_audio(
    key: Annotated[str, Path(pattern=r"^[0-9a-f]{64}$")], services: ServicesDep, leases: RequestLeases
) -> Response:
    """Play an already-generated clip by its content key (previews, direct media URLs)."""
    leases.enter_context(services.audio_cache.reserve(key))
    audio = services.audio_cache.get(key)
    if audio is None:
        raise NotFoundError("That audio is no longer cached. Generate it again.", code="audio_not_cached")
    return _audio_response(audio)


@router.get(
    "/documents/{document_id}/segments/{index}/audio",
    response_class=FileResponse,
    dependencies=[Depends(request_leases)],
)
async def segment_audio(
    request: Request,
    services: ServicesDep,
    document_id: Annotated[str, Path(pattern=r"^[0-9a-f]{32}$")],
    index: Annotated[int, Path(ge=0)],
    voice: VoiceId,
    pace: Pace = 1.0,
    prefetch: bool = False,
) -> Response:
    priority = PRIORITY_PREFETCH if prefetch else PRIORITY_PLAYBACK
    try:
        audio, words = await services.synthesis.segment_audio(
            document_id, index, voice, pace, priority, request.is_disconnected
        )
    except ClientGoneError:
        return Response(status_code=499)
    return _audio_response(audio, words)


@router.post("/voices/{voice_id}/preview", response_class=FileResponse, dependencies=[Depends(request_leases)])
async def preview_voice(
    request: Request,
    services: ServicesDep,
    voice_id: Annotated[str, Path(min_length=3, max_length=120, pattern=VOICE_ID_PATTERN)],
    body: PreviewRequest,
) -> Response:
    try:
        audio = await services.synthesis.render(
            voice_id,
            body.text or _PREVIEW_BY_ENGINE.get(voice_id.partition(":")[0], PREVIEW_TEXT),
            "sentence",
            body.pace,
            PRIORITY_PREVIEW,
            request.is_disconnected,
        )
    except ClientGoneError:
        return Response(status_code=499)
    return _audio_response(audio)


@router.post(
    "/documents/{document_id}/narration-rules/preview",
    response_class=FileResponse,
    dependencies=[Depends(request_leases)],
)
async def preview_narration_rule(
    document_id: DocumentId, body: NarrationRulePreview, request: Request, services: ServicesDep
) -> Response:
    services.styling.narration_rules.get(document_id)
    if not body.original and body.rule.trigger in PACE_TRIGGERS and not services.synthesis.supports_pace(body.voice_id):
        raise ConflictError(
            "This voice cannot change speaking pace. Choose a voice with pace control.", code="pace_unsupported"
        )
    boundary = "sentence" if body.rule.trigger in PACE_TRIGGERS else "paragraph"
    text = _PREVIEW_BY_ENGINE.get(body.voice_id.partition(":")[0], PREVIEW_TEXT)
    spans: EmphasisSpans = ()
    if (strength := body.rule.emphasis) is not None and services.synthesis.supports_emphasis(body.voice_id):
        text = EMPHASIS_PREVIEW
        spans = tuple(
            (start, start + len(word), strength)
            for word in _EMPHASIS_WORDS[body.rule.trigger]
            for start in (text.index(word),)
        )
    plan = SegmentPlan(body.voice_id, rules=RuleEffects() if body.original else RuleEffects.preview(body.rule, spans))
    try:
        audio = await services.synthesis.render(
            plan, text, boundary, body.pace, PRIORITY_PREVIEW, request.is_disconnected
        )
    except ClientGoneError:
        return Response(status_code=499)
    return _audio_response(audio)
