# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Wire-format models for the documents API.

Scope: Library summaries (with the author, whether there is a cover, and how the document is organised:
``shelf.py``), document detail with sections, section contents, paste and web page requests, section
corrections (title and where it starts), search results and reading-progress updates. Counts come
twice: of all the extracted text (as stored) and of what is read aloud, without skipped sentences and the
markers left unread; ``estimated_seconds`` is a character-rate estimate of what is read aloud.
Does NOT belong: Internal extraction structures (``types.py``).
"""

from __future__ import annotations

from typing import Literal

from pydantic import Field

from ltts.common import ApiModel
from ltts.documents.pdf_ocr import MAX_OCR_PAGES
from ltts.documents.shelf import ShelfFacets
from ltts.documents.structures import Indentation

CHARS_PER_SECOND = 15.0
MAX_TITLE_CHARS = 200
MAX_PDF_REVIEW_RANGES = 32
SIMPLE_TTS_MAX_CHARS = 6_000


class SimpleTtsText(ApiModel):
    text: str = Field(max_length=SIMPLE_TTS_MAX_CHARS)


class ReadingProgress(ApiModel):
    segment_index: int
    voice_id: str | None
    updated_at: str
    percent: float


class SectionOut(ApiModel):
    index: int
    title: str
    start_segment: int
    segment_count: int
    page: int | None = None


class DocumentSummary(ApiModel):
    id: str
    title: str
    filename: str | None
    file_type: str
    size_bytes: int
    char_count: int  # all the extracted text
    word_count: int  # all the extracted text
    spoken_char_count: int  # what is read aloud: no skipped sentences, no footnote or citation markers
    spoken_word_count: int
    page_count: int | None
    segment_count: int
    section_count: int
    estimated_seconds: float  # listening time for what is read aloud
    created_at: str
    last_opened_at: str | None
    progress: ReadingProgress | None = None
    author: str | None  # from the audiobook details, for sorting and searching the library
    language: str | None = None  # as declared by the imported book
    has_cover: bool = False
    shelf: ShelfFacets  # folder, favourite, type, genres, tags, collections
    bundled_work_id: str | None = None  # set when the document is one of the books that ship with the app
    retained_source_bytes: int | None = None  # actual stored EPUB bytes for an included book


class DocumentDetail(DocumentSummary):
    sections: list[SectionOut]
    warnings: list[str]


class LargeDocumentReview(ApiModel):
    """A local import choice. No library row or temporary upload is retained."""

    digest: str
    threshold: int
    characters: int | None
    chapters: list[str]


class PdfPreviewPage(ApiModel):
    page: int
    text: str


class PdfPreview(ApiModel):
    id: str
    page_count: int
    pages: list[PdfPreviewPage]
    warnings: list[str]


class PdfReviewedRange(ApiModel):
    preview_id: str = Field(pattern=r"^[0-9a-f]{32}$")
    pages: list[str] = Field(min_length=1, max_length=MAX_OCR_PAGES)


class PdfPreviewCommit(PdfReviewedRange):
    """Save the checked page ranges together. A single range uses the original request shape."""

    additional_ranges: list[PdfReviewedRange] = Field(default_factory=list, max_length=MAX_PDF_REVIEW_RANGES - 1)


class SegmentOut(ApiModel):
    index: int
    section_index: int
    paragraph_index: int
    kind: Literal["heading", "paragraph"]
    boundary: Literal["sentence", "line", "paragraph", "section"]  # "line": a verse line ends here
    text: str
    indentation: Indentation | None = None


class SectionContent(ApiModel):
    section_index: int
    segments: list[SegmentOut]


class PasteTextRequest(ApiModel):
    text: str = Field(min_length=1, max_length=2_000_000)
    title: str | None = Field(default=None, max_length=MAX_TITLE_CHARS)
    speech_marks: bool = False  # read {pause 2s}, {voice Sam}...{/voice} and the like as instructions


class WebPageRequest(ApiModel):
    url: str = Field(min_length=1, max_length=2_048)


class SearchHit(ApiModel):
    segment_index: int
    section_index: int
    text: str  # the whole sentence; the client marks the match


class SearchResults(ApiModel):
    query: str
    total: int  # every matching sentence, even beyond the hits returned
    hits: list[SearchHit]


class SectionUpdate(ApiModel):
    """A reader's correction to a section: a new title, and/or the sentence it should start at."""

    title: str | None = Field(default=None, min_length=1, max_length=MAX_TITLE_CHARS)
    start_segment: int | None = Field(default=None, ge=0)


class ProgressUpdate(ApiModel):
    segment_index: int = Field(ge=0)
    voice_id: str | None = Field(default=None, max_length=120)
