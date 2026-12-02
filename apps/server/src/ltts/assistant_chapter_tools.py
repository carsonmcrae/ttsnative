# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Let the assistant inspect a book outline and propose a chapter's reading voice.

Scope: Section metadata and the existing opinionated sentence voice rules.
Does NOT belong: Authorizing tools, synthesis, or supplying book text to a model.
"""

from __future__ import annotations

from pydantic import Field

from ltts.agent.schemas import Identifier, Voice
from ltts.assistant_action_types import ActionContext, ActionPlan, ToolInput, ToolOutput, tool
from ltts.documents.styling import MAX_STYLED, SegmentStyleUpdate
from ltts.documents.styling_router import update_styles
from ltts.engines.base import VoiceInfo
from ltts.errors import AppError, ConflictError, NotFoundError


class Outline(ToolInput):
    document_id: Identifier
    section_number: int | None = Field(default=None, ge=1, le=100_000)


class ChapterVoice(ToolInput):
    document_id: Identifier
    section_index: int = Field(ge=0, le=100_000)
    voice_id: Voice | None


def available_app_voice(ctx: ActionContext, voice_id: str) -> VoiceInfo:
    spec = next((voice for voice in ctx.services.engines.voices() if voice.id == voice_id and voice.available), None)
    if spec is None:
        raise NotFoundError("That voice is unavailable. Choose an installed voice from the catalogue.")
    return spec


def _outline(ctx: ActionContext, args: Outline) -> ActionPlan:
    book = ctx.services.document_repo.get(args.document_id, opened=False)
    chapters = (
        book.sections[:12]
        if args.section_number is None
        else [chapter for chapter in book.sections if chapter.index + 1 == args.section_number]
    )
    metadata = [{"sectionIndex": chapter.index, "title": chapter.title[:180]} for chapter in chapters]
    summary = f"Read the chapter titles in {book.title}."
    return ActionPlan(summary, "", lambda: ToolOutput(summary, {"chapters": metadata}))


def _chapter_voice(ctx: ActionContext, args: ChapterVoice) -> ActionPlan:
    repo = ctx.services.document_repo
    doc = repo.get(args.document_id, opened=False)
    span = repo.section_span(doc.id, args.section_index)
    if len(span) > MAX_STYLED:
        raise AppError("This chapter is too long for a single voice change. Use a smaller passage in the reader.")
    choice = available_app_voice(ctx, args.voice_id) if args.voice_id is not None else None
    update = SegmentStyleUpdate(indexes=list(span), voice_id=choice.id if choice else None)
    title = doc.sections[args.section_index].title

    def apply() -> ToolOutput:
        if span != repo.section_span(doc.id, args.section_index):
            raise ConflictError("The chapter boundaries changed. Ask again before changing the voice.")
        update_styles(doc.id, update, ctx.services)
        return ToolOutput(f"Updated whole-sentence voices in {title}.")

    if choice is None:
        preview = f"Remove whole-sentence voice overrides from all {len(span)} sentences in {title}."
    else:
        preview = (
            f"Use {choice.name} for all {len(span)} sentences in {title}, including quoted speech. "
            "This replaces existing sentence-level voice choices. Character assignments remain saved."
        )
    return ActionPlan(f"Change the voice in {title}", preview, apply)


CHAPTER_TOOLS = (
    tool(
        "book_outline",
        "Get chapter titles and section indices in a known book, without its text.",
        "read",
        Outline,
        _outline,
    ),
    tool(
        "set_chapter_voice",
        "Give all sentences in a known chapter one voice, or clear its overrides with null.",
        "confirm",
        ChapterVoice,
        _chapter_voice,
    ),
)
