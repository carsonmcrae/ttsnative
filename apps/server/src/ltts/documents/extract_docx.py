# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: DOCX extraction with python-docx after container validation.

Scope: Pre-validates the ZIP (limits, no XML entity declarations) before python-docx touches it;
walks body paragraphs and tables in document order, retains authored running heads and footers,
and preserves chapter and heading structure. Macros and embedded objects are never executed or read.
Does NOT belong: Generic ZIP checks (``safezip.py``).
"""

from __future__ import annotations

from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from itertools import count
from pathlib import Path

import docx
from docx.document import Document as DocxDocument
from docx.table import Table
from docx.text.paragraph import Paragraph

from ltts.documents.normalize import clean_inline
from ltts.documents.safezip import SafeZip
from ltts.documents.structures import Block, ExtractedSection, Extraction, ExtractionLimits, ParagraphFormat
from ltts.documents.word_format import formatting
from ltts.documents.word_page_text import PageTextKind, WordPageText, page_paragraph_text, word_sections
from ltts.errors import DocumentExtractionError


def _heading_level(paragraph: Paragraph) -> int | None:
    name = (paragraph.style.name if paragraph.style is not None else "") or ""
    if name == "Title":
        return 1
    if name.startswith("Heading "):
        suffix = name.removeprefix("Heading ").strip()
        return int(suffix) if suffix.isdigit() else None
    return None


def _starts_section(level: int | None) -> bool:
    """Title and Heading 1–2 open a new section; deeper headings stay inside the current one."""
    return level is not None and level <= 2


@dataclass(frozen=True)
class _Item:
    block: Block
    starts_section: bool = False
    formatting: ParagraphFormat | None = None


def _paragraph_items(element: Paragraph, furniture: PageTextKind | None) -> Iterator[_Item]:
    text = clean_inline(page_paragraph_text(element) if furniture else element.text)
    if text:
        level = _heading_level(element) if furniture is None else None
        fmt = formatting(element)
        yield _Item(
            Block(
                "heading" if level else "paragraph",
                text,
                furniture,
                emphasis=fmt.spans if fmt and fmt.text == text else [],
                indentation=fmt.indentation if fmt and not level else None,
            ),
            _starts_section(level),
            fmt,
        )


def _table_items(element: Table, table_id: int, furniture: PageTextKind | None) -> Iterator[_Item]:
    for row in element.rows:
        cells = [
            clean_inline(
                "\n".join(page_paragraph_text(paragraph) for paragraph in cell.paragraphs) if furniture else cell.text
            )
            for cell in row.cells
        ]
        visible = list(dict.fromkeys(cell for cell in cells if cell))
        if visible:
            text = "; ".join(visible)
            yield _Item(
                Block("paragraph", text, furniture),
                formatting=ParagraphFormat(text, table=table_id, cells=cells),
            )


def _items(
    source: Iterable[Paragraph | Table], table_ids: Iterator[int], furniture: PageTextKind | None = None
) -> Iterator[_Item]:
    for element in source:
        if isinstance(element, Paragraph):
            yield from _paragraph_items(element, furniture)
        else:
            table_id = next(table_ids)
            yield from _table_items(element, table_id, furniture)


def _reading_items(document: DocxDocument) -> Iterator[_Item]:
    table_ids = count()
    page_text = WordPageText(document)
    for section, source in word_sections(document):
        body = _items(source, table_ids)
        first = next(body, None)
        if first and first.starts_section:
            yield first
            first = None
        if section is not None:
            yield from _items(page_text.blocks(section, "header"), table_ids, "header")
        if first:
            yield first
        yield from body
        if section is not None:
            yield from _items(page_text.blocks(section, "footer"), table_ids, "footer")


def _sections(items: Iterable[_Item], first_title: str) -> tuple[list[ExtractedSection], dict[int, ParagraphFormat]]:
    sections: list[ExtractedSection] = []
    formats: dict[int, ParagraphFormat] = {}
    current = ExtractedSection(title=first_title)
    for index, item in enumerate(items):
        if item.formatting:
            formats[index] = item.formatting
        if item.starts_section:
            if current.blocks:
                sections.append(current)
            current = ExtractedSection(title=item.block.text[:200], blocks=[item.block])
        else:
            current.blocks.append(item.block)
    if current.blocks:
        sections.append(current)
    return sections, formats


def extract_docx_file(path: Path, title: str | None, limits: ExtractionLimits) -> Extraction:
    with SafeZip(path, limits) as container:
        container.assert_no_entities()
    try:
        document = docx.Document(str(path))
    except Exception as exc:  # python-docx raises a variety of parser errors for damaged files
        raise DocumentExtractionError("The DOCX file could not be read.", code="corrupt_document") from exc

    core_title = (document.core_properties.title or "").strip() or None
    sections, formats = _sections(_reading_items(document), core_title or title or "Document")
    return Extraction(title=core_title or title, sections=sections, formatting=formats)
