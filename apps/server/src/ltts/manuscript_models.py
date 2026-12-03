# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Shared Writing Desk inputs and the metadata returned by its routes and tools.

Scope: Validated manuscript fields, archived revision metadata, and word counts.
Does NOT belong: Database writes, restoration or download formatting.
"""

from __future__ import annotations

from typing import Annotated, Literal

from fastapi import Path
from markdown_it import MarkdownIt
from pydantic import AfterValidator, ConfigDict, Field

from ltts.common import ApiModel
from ltts.documents.normalize import word_count

_TITLE_LIMIT = 180
_CHAPTER_LIMIT = 200_000
_ID_FORMAT = r"^[0-9a-f]{32}$"
_MARKDOWN = MarkdownIt("commonmark", {"html": False})


def _title(value: str) -> str:
    cleaned = " ".join(value.split())
    if not cleaned:
        raise ValueError("Enter a title.")
    return cleaned


Title = Annotated[str, Field(min_length=1, max_length=_TITLE_LIMIT), AfterValidator(_title)]
ChapterId = Annotated[str, Field(pattern=_ID_FORMAT)]
ManuscriptId = Annotated[str, Path(pattern=_ID_FORMAT)]
RevisionNumber = Annotated[int, Path(ge=1)]
RevisionReason = Literal["created", "saved", "restored"]


class ManuscriptChapter(ApiModel):
    model_config = ConfigDict(extra="forbid")

    id: ChapterId
    title: Title
    text: str = Field(max_length=_CHAPTER_LIMIT)


class ManuscriptStart(ApiModel):
    model_config = ConfigDict(extra="forbid")

    title: Title


class ManuscriptWrite(ManuscriptStart):
    author: str = Field(max_length=_TITLE_LIMIT)
    revision: int = Field(ge=1)
    chapters: list[ManuscriptChapter] = Field(min_length=1, max_length=120)


class Manuscript(ManuscriptWrite):
    id: str
    updated_at: str
    created_at: str
    created_at_inferred: bool
    word_count: int
    chapter_count: int


class ManuscriptSummary(ApiModel):
    id: str
    title: str
    author: str
    updated_at: str
    created_at: str
    created_at_inferred: bool
    chapter_count: int
    word_count: int
    revision: int


class ManuscriptRevision(ApiModel):
    title: str
    author: str
    saved_at: str
    revision: int
    chapter_count: int
    word_count: int
    reason: RevisionReason


class RestoreManuscriptRevision(ApiModel):
    model_config = ConfigDict(extra="forbid")

    expected_revision: int = Field(ge=1)


def count_manuscript_words(chapters: list[ManuscriptChapter]) -> int:
    """Count readable chapter words, excluding markup, link destinations and fenced code."""
    return sum(
        word_count(
            "".join(
                part.content if part.type in {"text", "code_inline", "image"} else " "
                for part in token.children or []
                if part.type in {"text", "code_inline", "image", "softbreak", "hardbreak"}
            )
        )
        for chapter in chapters
        for token in _MARKDOWN.parse(chapter.text)
        if token.type == "inline"
    )
