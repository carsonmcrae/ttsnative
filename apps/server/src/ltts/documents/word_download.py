# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Write Word files with formatted text and explicitly requested review comments.

Scope: Native runs, lists, tables, section breaks and review comments with text-range anchors.
Does NOT belong: Parsing original packages or uploading generated files.
"""

from __future__ import annotations

import io
from itertools import pairwise
from typing import TYPE_CHECKING

import docx
from docx.document import Document
from docx.shared import Pt
from docx.table import _Row
from docx.text.paragraph import Paragraph
from docx.text.run import Run

if TYPE_CHECKING:
    from ltts.documents.document_export import Chapter, ExportBlock


def _runs(paragraph: Paragraph, block: ExportBlock) -> list[tuple[int, int, Run]]:
    cuts = sorted({p for note in block.notes for p in (note.start, note.stop)})
    placed: list[tuple[int, int, Run]] = []
    start = 0
    for piece in block.runs():
        end = start + len(piece.text)
        points = [start, *(p for p in cuts if start < p < end), end]
        for left, right in pairwise(points):
            run = paragraph.add_run(piece.text[left - start : right - start])
            if piece.bold:
                run.bold = True
            if piece.italic:
                run.italic = True
            placed.append((left, right, run))
        start = end
    return placed


def _paragraph(document: Document, block: ExportBlock, *, page_break: bool) -> None:
    listing = _STYLES.get(block.fmt.listing) if block.fmt else None
    paragraph = (
        document.add_heading(level=block.heading_level)
        if block.kind == "heading"
        else document.add_paragraph(style=listing)
    )
    if page_break:
        paragraph.paragraph_format.page_break_before = True
    if block.indentation is not None:
        paragraph.paragraph_format.first_line_indent = Pt(18 if block.indentation == "indent" else 0)
    placed = _runs(paragraph, block)
    for note in block.notes:
        selected = [run for left, right, run in placed if left < note.stop and right > note.start]
        document.add_comment(runs=selected, text=note.body, author="Reader", initials="")


def _fill_table_row(document: Document, row: _Row, cells: list[str], block: ExportBlock) -> None:
    for cell, text in zip(row.cells, cells, strict=True):
        cell.text = text
    for note in block.notes:
        document.add_comment(
            runs=[r for cell in row.cells for p in cell.paragraphs for r in p.runs],
            text=note.body,
            author="Reader",
            initials="",
        )


_STYLES = {
    "bullet": "List Bullet",
    "bullet-2": "List Bullet 2",
    "bullet-3": "List Bullet 3",
    "number": "List Number",
    "number-2": "List Number 2",
    "number-3": "List Number 3",
}


def _write_chapter(document: Document, chapter: Chapter, *, page_break: bool) -> None:
    table = None
    previous = None
    for position, block in enumerate(chapter.rendered()):
        cells = block.cells()
        if cells and block.fmt:
            if table is None or previous != block.fmt.table or len(table.columns) != len(cells):
                table = document.add_table(rows=0, cols=len(cells))
            _fill_table_row(document, table.add_row(), cells, block)
            previous = block.fmt.table
        else:
            table = None
            _paragraph(document, block, page_break=position == 0 and page_break)


def word_document(
    chapters: list[Chapter], *, title: str = "", author: str = "", chapter_breaks: bool = True, cover_page: bool = False
) -> bytes:
    document = docx.Document()
    document.core_properties.title = title
    document.core_properties.author = author
    document.core_properties.comments = ""
    for index, chapter in enumerate(chapters):
        page_break = (chapter_breaks and index > 0) or (cover_page and index == 1)
        _write_chapter(document, chapter, page_break=page_break)
    buf = io.BytesIO()
    document.save(buf)
    return buf.getvalue()
