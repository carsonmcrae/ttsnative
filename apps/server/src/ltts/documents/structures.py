# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Plain data structures passed between extraction, segmentation and storage.

Scope: Extractor output (sections of blocks), segmentation output, and the limits object handed to
sandboxed extractors. All are picklable so they can cross the extraction process boundary. A block
(and its segments) can be page furniture or a page's footnote, kept so the reader can see it and
skipped when reading.
Does NOT belong: API response models (``schemas.py``) or persistence (``repository.py``).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import StrEnum
from typing import Literal


class DocumentType(StrEnum):
    TEXT = "txt"
    MARKDOWN = "md"
    PDF = "pdf"
    DOCX = "docx"
    EPUB = "epub"
    HTML = "html"
    FB2 = "fb2"
    MOBI = "mobi"
    PASTE = "paste"


BlockKind = Literal["heading", "paragraph"]
Indentation = Literal["indent", "no-indent"]
# What follows a segment: the end of a sentence, of a line inside its paragraph (verse, an address),
# of a paragraph, or of a section. Each gets its own pause when read.
Boundary = Literal["sentence", "line", "paragraph", "section"]
# A PDF's running header or footer, page number, or footnote text at the foot of a page.
Furniture = Literal["header", "footer", "page_number", "footnote_text"]
PageEdge = Literal["header", "footer"]
# Offsets in the underlying text, followed by bold and italic flags.
EmphasisSpan = tuple[int, int, bool, bool]


@dataclass(slots=True)
class Block:
    kind: BlockKind
    text: str
    furniture: Furniture | None = None
    # The block ends with a line break inside its paragraph (``<br>``): the next block continues the
    # same paragraph, so verse keeps its lines without a paragraph's pause or gap between them.
    line_break: bool = False
    emphasis: list[EmphasisSpan] = field(default_factory=list)
    indentation: Indentation | None = None
    page_edge: PageEdge | None = None


@dataclass(slots=True)
class ExtractedSection:
    title: str
    blocks: list[Block] = field(default_factory=list)
    page: int | None = None


@dataclass(slots=True)
class ParagraphFormat:
    text: str
    spans: list[EmphasisSpan] = field(default_factory=list)
    listing: str = ""
    table: int | None = None
    cells: list[str] = field(default_factory=list)
    indentation: Indentation | None = None


@dataclass(slots=True)
class Extraction:
    title: str | None
    sections: list[ExtractedSection]
    page_count: int | None = None
    warnings: list[str] = field(default_factory=list)
    # Book metadata some formats carry (FB2 title-info, MOBI EXTH).
    author: str | None = None
    language: str | None = None
    formatting: dict[int, ParagraphFormat] = field(default_factory=dict)


@dataclass(slots=True, frozen=True)
class ExtractionLimits:
    max_text_chars: int
    max_pdf_pages: int
    max_archive_entries: int
    max_archive_uncompressed_bytes: int
    max_compression_ratio: int
    # Absolute monotonic deadline set by the parser supervisor for optional child commands.
    command_deadline: float | None = None
    # A preview reads a bounded range instead of importing the whole PDF.
    pdf_preview: tuple[int, int | None] | None = None
    review_large: bool = False


@dataclass(slots=True)
class Segment:
    index: int
    section_index: int
    paragraph_index: int
    kind: BlockKind
    boundary: Boundary
    text: str
    furniture: Furniture | None = None
    emphasis: list[EmphasisSpan] = field(default_factory=list)
    indentation: Indentation | None = None
    page_edge: PageEdge | None = None


@dataclass(slots=True)
class SectionInfo:
    index: int
    title: str
    start_segment: int
    segment_count: int
    page: int | None = None
