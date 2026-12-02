# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify that Markdown without readable image text leaves no stray line break.

Scope: Image-only lines before and after a readable line.
Does NOT belong: Markdown presentation or audio playback.
"""

from __future__ import annotations

from ltts.documents.extract_markdown import markdown_to_extraction
from ltts.documents.structures import Extraction


def lines_of(extraction: Extraction) -> list[tuple[str, bool]]:
    return [(block.text, block.line_break) for section in extraction.sections for block in section.blocks]


def test_a_line_without_readable_text_leaves_no_dangling_break() -> None:
    assert lines_of(markdown_to_extraction("Text\n![](x.png)", "Doc")) == [("Text", False)]
    assert lines_of(markdown_to_extraction("![](x.png)\nText", "Doc")) == [("Text", False)]
