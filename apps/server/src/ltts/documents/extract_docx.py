# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: DOCX extraction with python-docx after container validation.

Scope: Pre-validates the ZIP (limits, no XML entity declarations) before python-docx touches it;
walks body paragraphs and tables in document order; Title/Heading 1–2 styles start sections and
deeper headings become heading blocks. Macros and embedded objects are never executed or read.
Does NOT belong: Generic ZIP checks (``safezip.py``).
"""

from __future__ import annotations

from pathlib import Path

import docx
from docx.document import Document as DocxDocument
from docx.table import Table
from docx.text.paragraph import Paragraph

from ltts.documents.normalize import clean_inline
from ltts.documents.safezip import SafeZip
from ltts.documents.structures import Block, ExtractedSection, Extraction, ExtractionLimits, ParagraphFormat
from ltts.documents.word_format import formatting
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


def _table_rows(table: Table, table_id: int) -> list[ParagraphFormat]:
    result = []
    for row in table.rows:
        cells = [clean_inline(cell.text) for cell in row.cells]
        visible = list(dict.fromkeys(cell for cell in cells if cell))
        if visible:
            result.append(ParagraphFormat(text="; ".join(visible), table=table_id, cells=cells))
    return result


def _iter_blocks(document: DocxDocument) -> tuple[list[tuple[str, int | None]], dict[int, ParagraphFormat]]:
    items: list[tuple[str, int | None]] = []
    formats: dict[int, ParagraphFormat] = {}
    for table_id, element in enumerate(document.iter_inner_content()):
        if isinstance(element, Paragraph):
            if not clean_inline(element.text):
                continue
            if fmt := formatting(element):
                formats[len(items)] = fmt
            items.append((element.text, _heading_level(element)))
        else:
            for fmt in _table_rows(element, table_id):
                formats[len(items)] = fmt
                items.append((fmt.text, None))
    return items, formats


def _sections(
    items: list[tuple[str, int | None]], formats: dict[int, ParagraphFormat], first_title: str
) -> list[ExtractedSection]:
    sections: list[ExtractedSection] = []
    current = ExtractedSection(title=first_title)
    for index, (raw_text, level) in enumerate(items):
        text = clean_inline(raw_text)
        fmt = formats.get(index)
        block = Block(
            "heading" if level else "paragraph",
            text,
            emphasis=fmt.spans if fmt and fmt.text == text else [],
            indentation=fmt.indentation if fmt and not level else None,
        )
        if _starts_section(level):
            if current.blocks:
                sections.append(current)
            current = ExtractedSection(title=text[:200], blocks=[block])
        else:
            current.blocks.append(block)
    if current.blocks:
        sections.append(current)
    return sections


def extract_docx_file(path: Path, title: str | None, limits: ExtractionLimits) -> Extraction:
    with SafeZip(path, limits) as container:
        container.assert_no_entities()
    try:
        document = docx.Document(str(path))
    except Exception as exc:  # python-docx raises a variety of parser errors for damaged files
        raise DocumentExtractionError("The DOCX file could not be read.", code="corrupt_document") from exc

    core_title = (document.core_properties.title or "").strip() or None
    items, formats = _iter_blocks(document)
    sections = _sections(items, formats, core_title or title or "Document")
    return Extraction(title=core_title or title, sections=sections, formatting=formats)
