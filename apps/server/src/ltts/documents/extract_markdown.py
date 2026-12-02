# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Markdown extraction into headed sections of readable paragraphs.

Scope: Parses CommonMark with raw HTML disabled; H1/H2 headings start sections, deeper headings
become heading blocks; links read as their text, images as their alt text; fenced code is skipped
with a single spoken note so listeners know something was omitted. A newline, two trailing spaces or
a trailing backslash inside a paragraph ends a line (``Block.line_break``), so poems and addresses
keep their lines; a blank line still starts a new paragraph.
Does NOT belong: Plain-text heuristics (``extract_text.py``).
"""

from __future__ import annotations

from pathlib import Path

from markdown_it import MarkdownIt
from markdown_it.token import Token

from ltts.documents.extract_text import decode_bytes
from ltts.documents.normalize import clean_inline
from ltts.documents.structures import Block, ExtractedSection, Extraction

_BLOCK_OPEN = {"paragraph_open", "heading_open", "list_item_open", "blockquote_open"}


def _inline_lines(token: Token) -> list[str]:
    """The readable lines of one inline run: a newline, two trailing spaces or a backslash ends a line."""
    lines: list[list[str]] = [[]]
    for child in token.children or []:
        if child.type in {"text", "code_inline"}:
            lines[-1].append(child.content)
        elif child.type == "image":
            lines[-1].append(child.content or "")
        elif child.type in {"softbreak", "hardbreak"}:
            lines.append([])
    return [text for text in (clean_inline("".join(parts)) for parts in lines) if text]


class SectionBuilder:
    """Accumulates blocks; H1/H2 headings start a new section."""

    def __init__(self, title: str) -> None:
        self.sections: list[ExtractedSection] = []
        self.current = ExtractedSection(title=title)

    def add(self, text: str, heading_level: int | None, *, line_break: bool = False) -> None:
        """Add a block; ``line_break`` says a line break (not a paragraph break) follows it."""
        if heading_level is not None and heading_level <= 2:
            self.flush()
            self.current = ExtractedSection(title=text, blocks=[Block("heading", text, line_break=line_break)])
        else:
            self.current.blocks.append(Block("heading" if heading_level else "paragraph", text, line_break=line_break))

    def flush(self) -> None:
        if self.current.blocks:
            self.sections.append(self.current)


def markdown_to_extraction(source: str, title: str | None) -> Extraction:
    tokens = MarkdownIt("commonmark", {"html": False}).parse(source)
    builder = SectionBuilder(title or "Document")
    pending_heading: int | None = None
    for token in tokens:
        if token.type == "heading_open":
            pending_heading = int(token.tag[1])
        elif token.type == "inline":
            lines = _inline_lines(token)
            if pending_heading is not None:
                lines = [" ".join(lines)] if lines else []  # a heading is one line, however it is written
            for number, line in enumerate(lines):
                builder.add(line, pending_heading, line_break=number < len(lines) - 1)
            pending_heading = None
        elif token.type in {"fence", "code_block"}:
            builder.add("(A code block is omitted here.)", None)
    builder.flush()
    sections = builder.sections
    doc_title = title
    if sections and sections[0].blocks and sections[0].blocks[0].kind == "heading":
        doc_title = sections[0].blocks[0].text
    return Extraction(title=doc_title, sections=sections)


def extract_markdown_file(path: Path, title: str | None) -> Extraction:
    return markdown_to_extraction(decode_bytes(path.read_bytes()), title)
