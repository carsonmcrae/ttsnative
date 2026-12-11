# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Plain-text and pasted-text extraction.

Scope: Encoding detection (UTF-8/UTF-16 with BOM, then UTF-8, then Windows-1252), paragraph
splitting on blank lines (or single newlines for line-per-paragraph text), and simple chapter
heading recognition ("Chapter 3", "PART TWO").
Does NOT belong: Markdown structure (``extract_markdown.py``).
"""

from __future__ import annotations

import os
import re
from collections.abc import Iterable
from pathlib import Path

from ltts.documents.markdown_indents import INDENT_SPACE
from ltts.documents.normalize import clean_inline, clean_text
from ltts.documents.structures import Block, ExtractedSection, Extraction, ExtractionLimits
from ltts.errors import DocumentExtractionError

_CHAPTER = re.compile(
    r"^(chapter|part|book|prologue|epilogue|section)\b[\w .:'’-]{0,60}$|^[IVXLC]{1,7}\.?$", re.IGNORECASE
)


def decode_bytes(raw: bytes) -> str:
    if raw.startswith(b"\xef\xbb\xbf"):
        return raw[3:].decode("utf-8", errors="replace")
    if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
        return raw.decode("utf-16", errors="replace")
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("cp1252", errors="replace")


def text_paragraphs(text: str) -> list[str]:
    cleaned = clean_text(text)
    # Blank lines separate paragraphs; text without any is treated as one paragraph per line.
    chunks = re.split(r"\n\s*\n", cleaned) if "\n\n" in cleaned else cleaned.split("\n")
    return [clean_inline(chunk) for chunk in chunks if chunk.strip()]


def text_to_extraction(text: str, title: str | None) -> Extraction:
    return _paragraphs_to_extraction(text_paragraphs(text), title)


def _paragraphs_to_extraction(paragraphs: Iterable[str], title: str | None) -> Extraction:
    sections: list[ExtractedSection] = []
    current = ExtractedSection(title=title or "Text")
    for raw in paragraphs:
        para = raw.lstrip(INDENT_SPACE)
        indented = para != raw
        if len(para) <= 70 and _CHAPTER.match(para):
            if current.blocks:
                sections.append(current)
            current = ExtractedSection(title=para, blocks=[Block("heading", para)])
            continue
        current.blocks.append(Block("paragraph", para, indentation="indent" if indented else None))
    if current.blocks:
        sections.append(current)
    return Extraction(title=title, sections=sections)


def _read_paragraphs(path: Path, encoding: str, errors: str, limit: int) -> Iterable[str]:
    """Retain readable lines; a blank line inside the document switches to paragraph mode."""
    groups: list[list[str]] = [[]]
    have_break = False
    chars = 0
    line_limit = 4 * limit
    with path.open(encoding=encoding, errors=errors) as source:
        while raw := source.readline(line_limit + 1):
            line = clean_inline(raw)
            chars += len(line)
            if chars > limit:
                raise DocumentExtractionError(
                    f"This document has more than {limit:,} readable characters. Split the text and try again.",
                    code="text_limit",
                )
            if len(raw) > line_limit:
                raise DocumentExtractionError(
                    "A line is too long for the text reader. Add line breaks and try again.", code="document_limit"
                )
            if not line:
                have_break = bool(groups[-1])
                continue
            if have_break:
                groups.append([])
                have_break = False
            groups[-1].append(INDENT_SPACE + line if raw.startswith(INDENT_SPACE) else line)
    return (
        groups[0]
        if len(groups) == 1
        else (" ".join([group[0], *(line.lstrip(INDENT_SPACE) for line in group[1:])]) for group in groups)
    )


def extract_text_file(path: Path, title: str | None, limits: ExtractionLimits) -> Extraction:
    with path.open("rb") as source:
        head = source.read(3)
    limit = limits.max_text_chars
    if head.startswith(b"\xef\xbb\xbf"):
        paragraphs = _read_paragraphs(path, "utf-8-sig", "replace", limit)
    elif head.startswith((b"\xff\xfe", b"\xfe\xff")):
        paragraphs = _read_paragraphs(path, "utf-16", "replace", limit)
    else:
        try:
            paragraphs = _read_paragraphs(path, "utf-8", "strict", limit)
        except UnicodeDecodeError:
            paragraphs = _read_paragraphs(path, "cp1252", "replace", limit)
    return _paragraphs_to_extraction(paragraphs, title)


def read_structured_source(path: Path, limits: ExtractionLimits, kind: str) -> bytes:
    """Bound whole-source parsers using the same source budget as an extracted archive."""
    with path.open("rb") as source:
        size = os.fstat(source.fileno()).st_size
        if size > limits.max_archive_uncompressed_bytes:
            raise DocumentExtractionError(
                f"This {kind} has too much source material to process in one pass. Split it or remove unused markup.",
                code="document_limit",
            )
        return source.read(size)
