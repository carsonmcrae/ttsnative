# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Markdown extraction into headed sections of readable paragraphs.

Scope: Parses CommonMark with raw HTML disabled; H1/H2 headings start sections, deeper headings
become heading blocks; links read as their text, images as their alt text; fenced code is skipped
with a single spoken note so listeners know something was omitted. Line breaks within body text
remain visible and get a shorter pause than blank lines. In headings, only explicit breaks do.
Does NOT belong: Plain-text heuristics (``extract_text.py``).
"""

from __future__ import annotations

from pathlib import Path

from markdown_it import MarkdownIt
from markdown_it.token import Token

from ltts.documents.extract_text import decode_bytes, read_structured_source
from ltts.documents.normalize import clean_inline
from ltts.documents.structures import Block, BlockKind, ExtractedSection, Extraction, ExtractionLimits


def _inline_blocks(token: Token, heading_level: int | None) -> list[Block]:
    lines: list[list[str]] = [[]]
    for child in token.children or []:
        if child.type in {"text", "code_inline", "image"}:
            lines[-1].append(child.content)
        elif child.type == "softbreak" and heading_level is not None:
            lines[-1].append(" ")
        elif child.type in {"softbreak", "hardbreak"}:
            lines.append([])
    readable = [line for parts in lines if (line := clean_inline("".join(parts)))]
    kind: BlockKind = "heading" if heading_level else "paragraph"
    return [Block(kind, text, line_break=i + 1 < len(readable)) for i, text in enumerate(readable)]


class SectionBuilder:
    """Accumulates blocks; H1/H2 headings start a new section."""

    def __init__(self, title: str | None) -> None:
        self.title = title
        self.sections: list[ExtractedSection] = []
        self.current = ExtractedSection(title=title or "Document")

    def add(self, blocks: list[Block], heading_level: int | None = None) -> None:
        """Add extracted blocks from one Markdown element or HTML line."""
        if heading_level is not None:
            heading = " ".join(block.text for block in blocks)
            if not self.current.blocks:
                self.title = heading
            if heading_level <= 2:
                self.flush()
                self.current = ExtractedSection(title=heading)
        self.current.blocks.extend(blocks)

    def flush(self) -> None:
        if self.current.blocks:
            self.sections.append(self.current)


def markdown_to_extraction(source: str, title: str | None) -> Extraction:
    tokens = MarkdownIt("commonmark", {"html": False}).parse(source)
    builder = SectionBuilder(title)
    pending_heading: int | None = None
    for token in tokens:
        if token.type == "heading_open":
            pending_heading = int(token.tag[1])
        elif token.type == "inline":
            blocks = _inline_blocks(token, pending_heading)
            if blocks:
                builder.add(blocks, pending_heading)
            pending_heading = None
        elif token.type in {"fence", "code_block"}:
            builder.add([Block("paragraph", "(A code block is omitted here.)")])
    builder.flush()
    return Extraction(title=builder.title, sections=builder.sections)


def extract_markdown_file(path: Path, title: str | None, limits: ExtractionLimits) -> Extraction:
    return markdown_to_extraction(decode_bytes(read_structured_source(path, limits, "Markdown file")), title)
