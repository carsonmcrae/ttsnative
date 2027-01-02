# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Orchestrate document ingestion from a saved upload or pasted text to stored segments.

Scope: Verify formats and capacity, run sandboxed extraction and cleanup, and store segments and warnings.
Web imports share the HTML pipeline. Temporary files are always removed.
Does NOT belong: HTTP concerns (``router.py``) or parsing (``extract_*``).
"""

from __future__ import annotations

import codecs
import hashlib
import json
import logging
import threading
from dataclasses import asdict, replace
from pathlib import Path
from typing import NamedTuple, cast

from ltts.common import MB, ensure_free_space, new_id
from ltts.config import Settings
from ltts.documents import cleanup
from ltts.documents.authoring_preview import AuthoringPreview
from ltts.documents.cleanup_store import records
from ltts.documents.details import MAX_AUTHOR_CHARS
from ltts.documents.emphasis import original_formats
from ltts.documents.extract_html import decode_html
from ltts.documents.extract_text import decode_bytes, text_paragraphs, text_to_extraction
from ltts.documents.extractors import extract
from ltts.documents.markdown_review import (
    MAX_MARKDOWN_DRAFT_CHARS,
    MarkdownPreview,
    MarkdownPreviewInput,
    MarkdownReadingPreview,
    reading_sample,
)
from ltts.documents.normalize import clean_inline, word_count
from ltts.documents.originals import PreviewFile, Source, display_filename
from ltts.documents.page_cleanup import PAGE_EDGE_KIND
from ltts.documents.repository import DocumentRepository
from ltts.documents.sandbox import extract_isolated
from ltts.documents.schemas import (
    MAX_PDF_REVIEW_RANGES,
    MAX_TITLE_CHARS,
    SIMPLE_TTS_MAX_CHARS,
    DocumentDetail,
    PdfPreview,
    PdfPreviewCommit,
    PdfPreviewPage,
    PdfReviewedRange,
)
from ltts.documents.segmenter import segment_extraction
from ltts.documents.sniff import detect_type
from ltts.documents.speech_marks import Annotation as MarkAnnotation
from ltts.documents.speech_marks import Encoded, MarkHooks, apply, encode, fold, strip
from ltts.documents.structures import (
    Block,
    DocumentType,
    ExtractedSection,
    Extraction,
    ExtractionLimits,
    SectionInfo,
    Segment,
)
from ltts.documents.styling import checked_annotations
from ltts.documents.url_import import fetch_page
from ltts.errors import BusyError, ConflictError, DocumentExtractionError, UnsupportedDocumentError

log = logging.getLogger("ltts.documents")


class _Source(NamedTuple):
    doc_type: DocumentType
    filename: str | None
    size: int
    sha256: str
    content: Source


class _Preview(NamedTuple):
    source: _Source
    title: str | None
    pages: tuple[int, ...]
    warnings: tuple[str, ...]


class _MarkdownDraft(NamedTuple):
    source: _Source
    text: str
    revised_copy: bool = False


_BUSY_WAIT_S = 30.0
_RECENT_PREVIEWS = MAX_PDF_REVIEW_RANGES
_RECENT_MARKDOWN_DRAFTS = 4
_SIMPLE_TTS_EXTENSIONS = frozenset({".txt", ".md", ".markdown", ".pdf", ".docx", ".epub"})


class DocumentService:
    def __init__(
        self,
        settings: Settings,
        repository: DocumentRepository,
        *,
        isolate: bool = True,
        marks: MarkHooks | None = None,
    ):
        self._settings = settings
        self._repo = repository
        self._isolate = isolate
        self._marks = marks  # speech marks in pasted text; off without them
        self._slots = threading.BoundedSemaphore(settings.max_concurrent_extractions)
        self._pdf_previews: dict[str, _Preview] = {}
        self._preview_lock = threading.Lock()
        self._markdown_drafts: dict[str, _MarkdownDraft] = {}
        self._markdown_lock = threading.Lock()

    @property
    def limits(self) -> ExtractionLimits:
        return self._extraction_limits(None)

    def _extraction_limits(self, preview: tuple[int, int | None] | None) -> ExtractionLimits:
        s = self._settings
        return ExtractionLimits(
            max_text_chars=s.max_text_chars,
            max_pdf_pages=s.max_pdf_pages,
            max_archive_entries=s.max_archive_entries,
            max_archive_uncompressed_bytes=s.max_archive_uncompressed_mb * MB,
            max_compression_ratio=s.max_compression_ratio,
            pdf_preview=preview,
        )

    def _check_capacity(self) -> None:
        if self._repo.count() >= self._settings.max_documents:
            raise ConflictError(
                f"Your library holds the maximum of {self._settings.max_documents} documents. Delete some first.",
                code="document_limit",
            )

    def _run_extraction(
        self,
        path: Path,
        doc_type: DocumentType,
        title: str,
        *,
        preview: tuple[int, int | None] | None = None,
        max_text_chars: int | None = None,
        review_large: bool = False,
    ) -> Extraction:
        if not self._slots.acquire(timeout=_BUSY_WAIT_S):
            raise BusyError("Other documents are still being processed. Try again in a moment.")
        try:
            limits = self._extraction_limits(preview)
            if max_text_chars is not None:
                limits = replace(limits, max_text_chars=max_text_chars, review_large=review_large)
            if not self._isolate:
                return extract(path, doc_type, title, limits)
            return extract_isolated(
                path,
                doc_type,
                title,
                limits,
                timeout_s=self._settings.extraction_timeout_s,
                memory_mb=self._settings.extraction_memory_mb,
            )
        finally:
            self._slots.release()

    def ingest_file(  # noqa: PLR0913 - Keep the provenance and optional metadata explicit.
        self,
        path: Path,
        filename: str,
        size: int,
        sha256: str,
        *,
        title: str | None = None,
        author: str | None = None,
        verified_text_chars: int | None = None,
        review_large: bool = False,
        epub_sections: str | None = None,
        preview: AuthoringPreview | None = None,
    ) -> DocumentDetail:
        """Import a file. A checksum-verified catalog edition may carry its measured text size."""
        try:
            self._check_capacity()
            label = display_filename(filename, MAX_TITLE_CHARS)
            doc_type = detect_type(path, label)
            text_limit = max(self._settings.max_text_chars, verified_text_chars or 0)
            extraction = self._run_extraction(
                path, doc_type, Path(label).stem, max_text_chars=text_limit, review_large=review_large
            )
            if epub_sections is not None:
                sections = extraction.sections
                if doc_type != DocumentType.EPUB or len(epub_sections) != len(sections) or "1" not in epub_sections:
                    raise ConflictError("Review the EPUB chapters again.", code="invalid_chapters")
                extraction.sections = [s for s, keep in zip(sections, epub_sections, strict=True) if keep == "1"]
                extraction.warnings.append(
                    f"Imported {len(extraction.sections)} of {len(sections)} EPUB sections. "
                    "The original download still contains the whole book."
                )
            if title is not None:
                extraction = replace(extraction, title=title)
            return self._store(extraction, _Source(doc_type, label, size, sha256, path), author=author, preview=preview)
        finally:
            path.unlink(missing_ok=True)

    def _markdown_draft_limit(self) -> int:
        return min(MAX_MARKDOWN_DRAFT_CHARS, self._settings.max_text_chars)

    def _markdown_review_limit_error(self) -> DocumentExtractionError:
        return DocumentExtractionError(
            f"Markdown review can open up to {self._markdown_draft_limit():,} characters of source text.",
            code="markdown_review_limit",
        )

    def _markdown_source_text(self, text: str) -> str:
        normalized = text.replace("\r\n", "\n").replace("\r", "\n")
        if len(normalized) > self._markdown_draft_limit():
            raise self._markdown_review_limit_error()
        return normalized

    def preview_markdown(self, path: Path, filename: str, size: int, sha256: str) -> MarkdownPreview:
        """Preview an upload without adding it to the library or changing the original bytes."""
        try:
            label = display_filename(filename, MAX_TITLE_CHARS)
            if detect_type(path, label) is not DocumentType.MARKDOWN:
                raise UnsupportedDocumentError("Choose a Markdown file to review.", code="markdown_required")
            limit = self._markdown_draft_limit()
            if size > 4 * limit + len(codecs.BOM_UTF8):
                raise self._markdown_review_limit_error()
            text = self._markdown_source_text(decode_bytes(path.read_bytes()))
            extraction = self._run_extraction(path, DocumentType.MARKDOWN, Path(label).stem)
            draft = _MarkdownDraft(_Source(DocumentType.MARKDOWN, label, size, sha256, PreviewFile(path)), text)
        finally:
            path.unlink(missing_ok=True)
        return self._save_markdown_preview(draft, extraction)

    def preview_saved_markdown(self, document_id: str) -> MarkdownPreview:
        saved = self._repo.markdown_source(document_id, 4 * self._markdown_draft_limit() + len(codecs.BOM_UTF8))
        text = self._markdown_source_text(decode_bytes(saved.content) if saved.edited is None else saved.edited)
        source = _Source(DocumentType.MARKDOWN, saved.filename, saved.size, saved.sha256, saved.content)
        draft = _MarkdownDraft(source, text, revised_copy=True)
        return self._save_markdown_preview(draft, self._reviewed_markdown(draft, None))

    def _save_markdown_preview(self, draft: _MarkdownDraft, extraction: Extraction) -> MarkdownPreview:
        preview_id = new_id()
        with self._markdown_lock:
            if len(self._markdown_drafts) >= _RECENT_MARKDOWN_DRAFTS:
                self._markdown_drafts.pop(next(iter(self._markdown_drafts)))
            self._markdown_drafts[preview_id] = draft
        return MarkdownPreview(id=preview_id, text=draft.text, reading=reading_sample(extraction))

    def _markdown_draft(self, preview_id: str) -> _MarkdownDraft:
        draft = self._markdown_drafts.get(preview_id)
        if draft is None:
            raise ConflictError(
                "This Markdown preview has expired. Review the file again.", code="markdown_preview_expired"
            )
        return draft

    def _reviewed_markdown(self, draft: _MarkdownDraft, edited_text: str | None) -> Extraction:
        text = draft.text if edited_text is None else edited_text
        if len(text) > self._markdown_draft_limit():
            raise self._markdown_review_limit_error()
        data = codecs.BOM_UTF8 + text.encode("utf-8")
        tmp = self._settings.path("tmp")
        ensure_free_space(tmp, len(data), self._settings.min_free_disk_mb)
        path = tmp / f"{new_id()}.markdown"
        try:
            path.write_bytes(data)
            title = Path(draft.source.filename or "Document").stem
            return self._run_extraction(path, DocumentType.MARKDOWN, title)
        finally:
            path.unlink(missing_ok=True)

    def refresh_markdown(self, body: MarkdownPreviewInput) -> MarkdownReadingPreview:
        with self._markdown_lock:
            draft = self._markdown_draft(body.preview_id)
        return reading_sample(self._reviewed_markdown(draft, body.text))

    def import_markdown(self, body: MarkdownPreviewInput) -> DocumentDetail:
        with self._markdown_lock:
            draft = self._markdown_draft(body.preview_id)
            edited = body.text if body.text != draft.text else None
            if draft.revised_copy and edited is None:
                raise ConflictError("Edit the Markdown before saving a revised copy.", code="markdown_unchanged")
            self._check_capacity()
            document = self._store(self._reviewed_markdown(draft, edited), draft.source, edited_markdown=edited)
            del self._markdown_drafts[body.preview_id]
            return document

    def extract_simple_tts(self, path: Path, filename: str) -> str:
        """Read a short document with the same limits and parser isolation as Library uploads."""
        limit = min(SIMPLE_TTS_MAX_CHARS, self._settings.max_text_chars)
        too_long = DocumentExtractionError(
            f"Simple TTS can open up to {limit:,} characters. Add longer documents in the Library.",
            code="simple_tts_text_limit",
        )
        try:
            label = display_filename(filename, MAX_TITLE_CHARS)
            if Path(label).suffix.lower() not in _SIMPLE_TTS_EXTENSIONS:
                raise UnsupportedDocumentError(
                    "Choose a TXT, Markdown, PDF, DOCX, or EPUB file. Open other supported formats in the Library.",
                    code="unsupported_file_type",
                )
            kind = detect_type(path, label)
            extracted = self._run_extraction(path, kind, Path(label).stem, max_text_chars=limit)
            text = "\n\n".join(
                "".join(block.text + ("\n" if block.line_break else "\n\n") for block in section.blocks).rstrip()
                for section in extracted.sections
            )
            if len(text) > limit:
                raise too_long
            return text
        except DocumentExtractionError as exc:
            if exc.code == "text_limit":
                raise too_long from None
            raise
        finally:
            path.unlink(missing_ok=True)

    def preview_pdf(
        self, path: Path, filename: str, size: int, sha256: str, first: int, last: int | None
    ) -> PdfPreview:
        try:
            label = display_filename(filename, MAX_TITLE_CHARS)
            doc_type = detect_type(path, label)
            if doc_type is not DocumentType.PDF:
                raise DocumentExtractionError("Choose a PDF to review its pages.", code="pdf_required")
            result = self._run_extraction(path, doc_type, Path(label).stem, preview=(first, last))
            with self._preview_lock:
                original = next(
                    (p.source.content for p in self._pdf_previews.values() if p.source.sha256 == sha256), None
                )
                if original is None:
                    ensure_free_space(path.parent, size, self._settings.min_free_disk_mb)
                    original = PreviewFile(path)
        finally:
            path.unlink(missing_ok=True)
        pages = [
            PdfPreviewPage(page=first + index, text=section.blocks[0].text)
            for index, section in enumerate(result.sections)
        ]
        preview_id = new_id()
        with self._preview_lock:
            if len(self._pdf_previews) >= _RECENT_PREVIEWS:
                self._pdf_previews.pop(next(iter(self._pdf_previews)))
            self._pdf_previews[preview_id] = _Preview(
                _Source(doc_type, label, size, sha256, original),
                result.title,
                tuple(page.page for page in pages),
                tuple(result.warnings),
            )
        # Preview extractions retain the original PDF count and one section per selected page.
        return PdfPreview(id=preview_id, page_count=cast(int, result.page_count), pages=pages, warnings=result.warnings)

    def _reviewed_range(self, body: PdfReviewedRange) -> _Preview:
        preview = self._pdf_previews.get(body.preview_id)
        if preview is None:
            raise ConflictError(
                "This PDF preview is no longer available. Preview the pages again.", code="pdf_preview_expired"
            )
        if len(body.pages) != len(preview.pages):
            raise DocumentExtractionError("Send the corrected text for each previewed page.", code="pdf_preview_pages")
        return preview

    def _reviewed_pages(self, source: _Source, batches: list[tuple[PdfReviewedRange, _Preview]]) -> dict[int, str]:
        pages: dict[int, str] = {}
        for body, preview in batches:
            if preview.source.sha256 != source.sha256:
                raise DocumentExtractionError(
                    "Review all page ranges from the same PDF file.", code="pdf_preview_source"
                )
            if pages.keys() & preview.pages:
                raise DocumentExtractionError(
                    "These reviewed ranges overlap. Review each original page only once.", code="pdf_preview_overlap"
                )
            pages.update(zip(preview.pages, body.pages, strict=True))
        if sum(map(len, pages.values())) > self._settings.max_text_chars:
            raise DocumentExtractionError("The reviewed text is longer than the configured limit.", code="text_limit")
        return pages

    def import_preview(self, body: PdfPreviewCommit) -> DocumentDetail:
        with self._preview_lock:
            primary = self._reviewed_range(body)
            ranges = [(body, primary), *((batch, self._reviewed_range(batch)) for batch in body.additional_ranges)]
            pages = self._reviewed_pages(primary.source, ranges)
            self._check_capacity()
            sections = [
                ExtractedSection(f"Page {page}", [Block("paragraph", text) for text in text_paragraphs(edited)], page)
                for page, edited in sorted(pages.items())
            ]
            warnings = list(dict.fromkeys(warning for _, preview in ranges for warning in preview.warnings))
            extraction = Extraction(primary.title, sections, page_count=len(sections), warnings=warnings)
            stored = self._store(extraction, primary.source)
            for batch, _ in ranges:
                del self._pdf_previews[batch.preview_id]
            return stored

    def import_web_page(self, url: str) -> DocumentDetail:
        """Fetch a public web page and add its readable text, read in the sandbox like an upload."""
        self._check_capacity()
        page = fetch_page(url, max_bytes=self._settings.max_upload_bytes)
        tmp_dir = self._settings.path("tmp")
        # Decoded here with the charset the site sent, then handed over as UTF-8 marked by a byte-order mark.
        data = codecs.BOM_UTF8 + decode_html(page.body, page.charset).encode("utf-8")
        ensure_free_space(tmp_dir, len(data), self._settings.min_free_disk_mb)
        path = tmp_dir / f"{new_id()}.page"
        try:
            path.write_bytes(data)
            extraction = self._run_extraction(path, DocumentType.HTML, page.host)
            label = page.address[:MAX_TITLE_CHARS]
            source = _Source(DocumentType.HTML, label, len(page.body), hashlib.sha256(page.body).hexdigest(), page.body)
            return self._store(extraction, source)
        finally:
            path.unlink(missing_ok=True)

    def ingest_text(self, text: str, title: str | None, *, speech_marks: bool = False) -> DocumentDetail:
        """Add pasted text; with ``speech_marks``, marks such as {pause 2s} become sentence annotations."""
        self._check_capacity()
        if len(text) > self._settings.max_text_chars:
            raise DocumentExtractionError("The pasted text is longer than the configured limit.", code="text_limit")
        marks = encode(text) if speech_marks and self._marks is not None else None
        extraction = text_to_extraction(marks.text if marks else text, title)
        if not extraction.sections:
            raise DocumentExtractionError("There's no readable text to add.", code="empty_document")
        raw = text.encode("utf-8")
        return self._store(
            extraction, _Source(DocumentType.PASTE, None, len(raw), hashlib.sha256(raw).hexdigest(), raw), marks
        )

    def _read_marks(
        self, segments: list[Segment], sections: list[SectionInfo], marks: Encoded
    ) -> tuple[list[Segment], list[SectionInfo], list[MarkAnnotation], list[str]]:
        """The sentences without their marks, and the annotations and warnings the marks make."""
        assert self._marks is not None  # noqa: S101 - only called when speech marks are enabled
        segments, sections = fold(segments, sections)
        annotations, warnings = apply([(s.index, s.text) for s in segments], marks.marks, self._marks.find_voice)
        for segment in segments:
            segment.text = strip(segment.text)
        for section in sections:
            section.title = strip(section.title)
        return segments, sections, annotations, marks.warnings + warnings

    def _store(
        self,
        extraction: Extraction,
        source: _Source,
        marks: Encoded | None = None,
        *,
        author: str | None = None,
        edited_markdown: str | None = None,
        preview: AuthoringPreview | None = None,
    ) -> DocumentDetail:
        doc_type, filename, size, sha256, content = source
        segments, sections = segment_extraction(extraction)
        warnings: list[str] = list(extraction.warnings)
        marked: list[MarkAnnotation] = []
        if marks is not None:
            segments, sections, marked, found = self._read_marks(segments, sections, marks)
            warnings += found
        if not segments:
            raise DocumentExtractionError("No readable text was found in this document.", code="empty_document")
        findings = cleanup.find(segments, sections, paged=extraction.page_count is not None)
        notice = cleanup.describe(findings.counts())
        warnings += [notice] if notice else []
        all_text = " ".join(s.text for s in segments)
        fallback = clean_inline(segments[0].text)[:60]
        title = clean_inline(extraction.title or "")[:MAX_TITLE_CHARS] or fallback or "Untitled"
        source_author = clean_inline(extraction.author or "")[:MAX_AUTHOR_CHARS] or None
        language = clean_inline(extraction.language or "")[:128] or None
        document_id = new_id()
        # The source and edited Markdown can occupy two copies until the WAL checkpoint.
        source_bytes = size + 4 * len(edited_markdown or "")
        ensure_free_space(self._settings.path(), 2 * source_bytes, self._settings.min_free_disk_mb)
        self._repo.insert(
            {
                "id": document_id,
                "title": title,
                "filename": filename,
                "file_type": doc_type.value,
                "size_bytes": size,
                "char_count": len(all_text),
                "word_count": word_count(all_text),
                "page_count": extraction.page_count,
                "segment_count": len(segments),
                "warnings_json": json.dumps(warnings),
                "source_sha256": sha256,
                "formatting": json.dumps(
                    {k: asdict(v) for k, v in original_formats(segments, extraction.formatting).items()}
                ),
                "edited_markdown": edited_markdown,
                "author": author if author is not None else source_author,
                "language": language,
            },
            sections,
            segments,
            checked_annotations(
                records(findings) + [(s.index, PAGE_EDGE_KIND, s.page_edge) for s in segments if s.page_edge]
            ),
            source=content,
            preview=preview,
        )
        for annotation in marked:
            assert self._marks is not None  # noqa: S101 - annotations only come from speech marks
            self._marks.annotate(document_id, annotation.index, annotation.kind, annotation.value)
        log.info(
            "document stored",
            extra={"document_id": document_id, "type": doc_type.value, "segments": len(segments)},
        )
        return self._repo.get(document_id, opened=preview is None)
