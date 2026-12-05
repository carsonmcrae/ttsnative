# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Wire models and reading samples for reviewing Markdown before import.

Scope: A bounded sample of the same heading and paragraph blocks the reader will show, and
the editable source returned for a temporary copy of a Markdown upload.
Does NOT belong: Retaining original files, parsing Markdown or storing library documents.
"""

from __future__ import annotations

from itertools import chain

from pydantic import Field

from ltts.common import ApiModel
from ltts.documents.markdown_indents import INDENT_SPACE
from ltts.documents.structures import BlockKind, Extraction

MAX_MARKDOWN_DRAFT_CHARS = 2_000_000
_SAMPLE_CHARS = 6_000
_SAMPLE_LINES = 100


class MarkdownPreviewBlock(ApiModel):
    kind: BlockKind
    text: str


class MarkdownReadingPreview(ApiModel):
    title: str
    blocks: list[MarkdownPreviewBlock]
    truncated: bool


class MarkdownPreview(ApiModel):
    id: str
    text: str
    reading: MarkdownReadingPreview


class MarkdownPreviewInput(ApiModel):
    preview_id: str = Field(pattern=r"^[0-9a-f]{32}$")
    text: str | None = Field(default=None, max_length=MAX_MARKDOWN_DRAFT_CHARS)


def reading_sample(extraction: Extraction) -> MarkdownReadingPreview:
    """Group lines as the reader does, stopping before a large draft fills the review panel."""
    paragraphs: list[MarkdownPreviewBlock] = []
    previous_line = False
    remaining = _SAMPLE_CHARS
    truncated = False
    blocks = chain.from_iterable(section.blocks for section in extraction.sections)
    for index, block in enumerate(blocks):
        if remaining <= 0 or index >= _SAMPLE_LINES:
            truncated = True
            break
        prefix = INDENT_SPACE if block.indentation == "indent" and not previous_line else ""
        display = prefix + block.text
        words = display[:remaining]
        if previous_line:
            paragraphs[-1].text += "\n" + words
        else:
            paragraphs.append(MarkdownPreviewBlock(kind=block.kind, text=words))
        previous_line = block.line_break
        remaining -= len(words) + 1
        if len(words) < len(display):
            truncated = True
            break
    return MarkdownReadingPreview(title=extraction.title or "Document", blocks=paragraphs, truncated=truncated)
