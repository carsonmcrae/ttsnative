# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: HTTP endpoints for how a document's sentences are read: styling, characters and takes.

Scope: Read and change a document's sentence styling (voice, effect, sound, speaking style, take,
pause and whether it is skipped) and its cast (the dialogue voice and whether quoted speech in
narration is voiced apart). Review the automatic cleanup, undo it or apply it again.
List the characters dialogue tags name and give each a voice; save a document's cast as a reusable
preset and apply one to another document. Make a candidate take of one sentence to listen to before
keeping it. Only one candidate is made at a time, so repeated clicks can't queue GPU work. Voices
must exist and sentences must belong to the document.
Does NOT belong: Storage and planning (``styling.py``, ``casting.py``) or synthesis.
"""

from __future__ import annotations

import asyncio
import dataclasses
from typing import Annotated

from fastapi import APIRouter, Path, Query, Request, Response
from pydantic import Field

from ltts.common import VOICE_ID_PATTERN, ApiModel
from ltts.container import Services, ServicesDep
from ltts.documents.cast_aliases import CharacterAliasesUpdate
from ltts.documents.casting import (
    CastPresetIn,
    CastPresetOut,
    CastReviewPage,
    CharacterAssignment,
    CharacterOut,
    SectionCharacterOut,
)
from ltts.documents.cleanup_store import CleanupOut, CleanupStore
from ltts.documents.page_cleanup import PageCleanupOut, PageCleanupStore, PageCleanupUpdate
from ltts.documents.quote_overrides import CastLineUpdate
from ltts.documents.styling import MAX_TAKE, CastUpdate, DocumentStylesOut, SegmentStyleUpdate
from ltts.errors import BusyError, ConflictError
from ltts.synthesis.scheduler import PRIORITY_PLAYBACK

router = APIRouter(prefix="/api", tags=["documents"])
DocumentId = Annotated[str, Path(pattern=r"^[0-9a-f]{32}$")]
PresetId = Annotated[str, Path(pattern=r"^[0-9a-f]{32}$")]
_making_take = asyncio.Lock()


class TakeRequest(ApiModel):
    voice_id: str = Field(max_length=120, pattern=VOICE_ID_PATTERN)
    pace: float = Field(default=1.0, ge=0.5, le=2.0)
    take: int | None = Field(default=None, ge=0, le=MAX_TAKE)  # None: the one after the sentence's current take


class SentenceTakeOut(ApiModel):
    take: int
    audio_url: str
    duration_s: float


def _check_voice(services: Services, voice_id: str | None) -> None:
    if voice_id is not None:
        services.engines.resolve(voice_id)  # raises voice_not_found for a voice that doesn't exist


def _check_sentences(services: Services, document_id: str, indexes: list[int]) -> None:
    count = services.document_repo.get(document_id).segment_count
    if any(not 0 <= index < count for index in indexes):
        raise ConflictError("Those sentences aren't part of this document.", code="segment_not_found")


@router.get("/documents/{document_id}/styles")
def get_styles(document_id: DocumentId, services: ServicesDep) -> DocumentStylesOut:
    services.document_repo.get(document_id)
    return services.styling.get(document_id)


@router.put("/documents/{document_id}/styles")
def update_styles(document_id: DocumentId, body: SegmentStyleUpdate, services: ServicesDep) -> DocumentStylesOut:
    """Set (or, with null, clear) a voice, effect, sound, style, take, pause or skip on the chosen sentences."""
    _check_sentences(services, document_id, body.indexes)
    _check_voice(services, body.voice_id)
    return services.styling.update(document_id, body)


@router.get("/documents/{document_id}/cleanup")
def get_cleanup(document_id: DocumentId, services: ServicesDep) -> CleanupOut:
    """What the automatic cleanup found (running headers, footers, page numbers, footnotes, footnote and
    citation markers) and the sentences skipped by hand, each with whether it applies now."""
    services.document_repo.get(document_id)
    return CleanupStore(services.db).report(document_id)


@router.post("/documents/{document_id}/cleanup/undo")
def undo_cleanup(document_id: DocumentId, services: ServicesDep) -> CleanupOut:
    """Read everything the cleanup skipped again; sentences skipped by hand stay skipped."""
    services.document_repo.get(document_id)
    return CleanupStore(services.db).undo(document_id)


@router.post("/documents/{document_id}/cleanup/apply")
def apply_cleanup(document_id: DocumentId, services: ServicesDep) -> CleanupOut:
    """Skip everything the cleanup found again."""
    services.document_repo.get(document_id)
    return CleanupStore(services.db).apply(document_id)


@router.get("/documents/{document_id}/page-cleanup")
def get_page_cleanup(document_id: DocumentId, services: ServicesDep) -> PageCleanupOut:
    return PageCleanupStore(services.db).get(document_id)


@router.put("/documents/{document_id}/page-cleanup")
def update_page_cleanup(document_id: DocumentId, body: PageCleanupUpdate, services: ServicesDep) -> PageCleanupOut:
    return PageCleanupStore(services.db).update(document_id, body)


@router.put("/documents/{document_id}/cast")
def update_cast(document_id: DocumentId, body: CastUpdate, services: ServicesDep) -> DocumentStylesOut:
    """Choose the voice for quoted dialogue (null: the reading voice) and whether it is split from narration."""
    services.document_repo.get(document_id)
    _check_voice(services, body.dialogue_voice_id)
    return services.styling.set_cast(document_id, body)


@router.get("/documents/{document_id}/characters")
def list_characters(document_id: DocumentId, services: ServicesDep) -> list[CharacterOut]:
    services.document_repo.get(document_id)
    return services.casting.list_for(document_id)


@router.get("/documents/{document_id}/sections/{section_index}/characters")
def get_section_characters(
    document_id: DocumentId, section_index: Annotated[int, Path(ge=0)], services: ServicesDep
) -> list[SectionCharacterOut]:
    """The named dialogue and assigned voices in the viewed section."""
    return services.casting.section_characters(document_id, section_index)


@router.put("/documents/{document_id}/characters")
def assign_character(document_id: DocumentId, body: CharacterAssignment, services: ServicesDep) -> list[CharacterOut]:
    """Give a character a voice (or, with null, take it away); a name not found in the text is kept too."""
    services.document_repo.get(document_id)
    _check_voice(services, body.voice_id)
    return services.casting.assign(document_id, body)


@router.put("/documents/{document_id}/characters/aliases")
def set_character_aliases(
    document_id: DocumentId, body: CharacterAliasesUpdate, services: ServicesDep
) -> list[CharacterOut]:
    services.document_repo.get(document_id)
    return services.casting.set_aliases(document_id, body)


class CastReviewQuery(ApiModel):
    offset: int = Field(default=0, ge=0)
    unassigned: bool = False
    q: str = Field(default="", max_length=160)
    section: int | None = Field(default=None, ge=0)
    index: int | None = Field(default=None, ge=0)


@router.get("/documents/{document_id}/cast/review")
def review_cast(
    document_id: DocumentId,
    services: ServicesDep,
    filters: Annotated[CastReviewQuery, Query()],
) -> CastReviewPage:
    return services.casting.review(
        document_id,
        filters.offset,
        filters.unassigned,
        query=filters.q,
        section=filters.section,
        target_index=filters.index,
    )


@router.put("/documents/{document_id}/cast/review/{index}", status_code=204)
def correct_speaker(
    document_id: DocumentId, index: Annotated[int, Path(ge=0)], body: CastLineUpdate, services: ServicesDep
) -> Response:
    _check_sentences(services, document_id, [index])
    services.casting.correct_speaker(document_id, index, body)
    return Response(status_code=204)


@router.get("/cast-presets")
def list_presets(services: ServicesDep) -> list[CastPresetOut]:
    return services.casting.presets()


@router.post("/documents/{document_id}/cast-presets", status_code=201)
def save_preset(document_id: DocumentId, body: CastPresetIn, services: ServicesDep) -> CastPresetOut:
    services.document_repo.get(document_id)
    return services.casting.save_preset(document_id, body)


@router.post("/documents/{document_id}/cast-presets/{preset_id}/apply")
def apply_preset(document_id: DocumentId, preset_id: PresetId, services: ServicesDep) -> list[CharacterOut]:
    services.document_repo.get(document_id)
    return services.casting.apply_preset(document_id, preset_id)


@router.delete("/cast-presets/{preset_id}", status_code=204)
def delete_preset(preset_id: PresetId, services: ServicesDep) -> Response:
    services.casting.delete_preset(preset_id)
    return Response(status_code=204)


@router.post("/documents/{document_id}/segments/{index}/takes")
async def make_take(
    document_id: DocumentId,
    index: Annotated[int, Path(ge=0)],
    body: TakeRequest,
    request: Request,
    services: ServicesDep,
) -> SentenceTakeOut:
    """Generate another take of one sentence to listen to; keep it by setting the sentence's take."""
    if _making_take.locked():
        raise BusyError("Still making the last take. Try again in a moment.", code="take_busy")
    async with _making_take:
        text, boundary = services.document_repo.segment(document_id, index)
        plan = services.synthesis.plan_segment(document_id, index, text, body.voice_id)
        if not services.synthesis.supports_takes(plan):
            raise ConflictError(
                "Built-in voices read a sentence the same way every time. Give the sentence a custom voice, "
                "or change its effect or style instead.",
                code="take_not_supported",
            )
        take = plan.take % MAX_TAKE + 1 if body.take is None else body.take
        candidate = dataclasses.replace(plan, take=take)
        audio = await services.synthesis.render(
            candidate, text, boundary, body.pace, PRIORITY_PLAYBACK, request.is_disconnected
        )
    return SentenceTakeOut(take=take, audio_url=f"/api/audio/{audio.key}", duration_s=round(audio.duration_s, 3))
