# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Preview and confirm speaker changes through the ordinary Cast Review operation.

Scope: Exact quotes and explicit whole-sentence corrections for dialogue without a quote span.
Does NOT belong: Speaker inference or writing to the document directly.
"""

from __future__ import annotations

from pydantic import Field

from ltts.agent.schemas import Identifier
from ltts.assistant_action_types import ActionContext, ActionPlan, ToolInput, ToolOutput, tool
from ltts.documents.casting import CastReviewLine
from ltts.documents.quote_overrides import CastLineUpdate, QuoteTarget
from ltts.documents.styling_router import correct_speaker
from ltts.errors import AppError, ConflictError, NotFoundError


class SpeakerCorrection(ToolInput):
    document_id: Identifier
    segment_index: int = Field(ge=0, le=2_000_000)
    speaker: str = Field(min_length=1, max_length=80)
    quote: str | None = Field(default=None, min_length=1, max_length=500)
    whole_sentence: bool = False


def _review_sentence(ctx: ActionContext, args: SpeakerCorrection) -> CastReviewLine:
    review = ctx.services.casting.review(args.document_id, 0, False, target_index=args.segment_index)
    if not review.lines:
        raise NotFoundError("Choose a dialogue sentence to correct its speaker.")
    return review.lines[0]


def _speaker_target(line: CastReviewLine, args: SpeakerCorrection) -> tuple[CastLineUpdate, str, str]:
    if args.whole_sentence:
        if args.quote is not None or line.quotes:
            raise AppError("This sentence has a quote target. Choose the exact quote instead.")
        current_speaker = (line.speaker or "") if line.source == "manual" else None
        body = CastLineUpdate(speaker=args.speaker, expected_speaker=current_speaker)
        return body, line.text, "dialogue sentence"

    targets = [quote for quote in line.quotes if args.quote is None or args.quote == quote.text]
    if len(targets) != 1:
        raise AppError("Choose the exact quote, or request the whole sentence for dialogue without a quote span.")
    target = targets[0]
    body = CastLineUpdate(
        speaker=args.speaker,
        expected_speaker=target.manual_speaker,
        quote=QuoteTarget(start=target.start, end=target.end, text=target.text),
    )
    return body, target.text, "quote"


def _speaker(ctx: ActionContext, args: SpeakerCorrection) -> ActionPlan:
    doc = ctx.services.document_repo.summary(args.document_id)
    line = _review_sentence(ctx, args)
    body, source_text, target_name = _speaker_target(line, args)

    def apply() -> ToolOutput:
        if args.whole_sentence:
            current = _review_sentence(ctx, args)
            if current.text != line.text or current.quotes:
                raise ConflictError("The sentence or its quote targets changed. Review the new text and try again.")
        correct_speaker(doc.id, args.segment_index, body, ctx.services)
        return ToolOutput(f"Set the selected {target_name}’s speaker to {body.speaker}.")

    return ActionPlan(
        f"Correct the {target_name} speaker in {doc.title}",
        f"{source_text}\n\nSpeaker: {body.speaker}",
        apply,
    )


CORRECT_SPEAKER = tool(
    "correct_speaker",
    "Correct one exact quote, or set wholeSentence for an untagged dialogue sentence without a quote span.",
    "confirm",
    SpeakerCorrection,
    _speaker,
)
