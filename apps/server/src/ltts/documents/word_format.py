# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Preserve safe Word formatting from the sandboxed import for reconstructed downloads.

Scope: Bold and italic runs, built-in list styles and uncomplicated table rows. Only known
formatting values cross the parser boundary. Relationships, macros and embedded objects do not.
Does NOT belong: Opening source files in the application server or modifying an original DOCX.
"""

from __future__ import annotations

from dataclasses import dataclass

from docx.text.paragraph import Paragraph
from docx.text.run import Run as DocxRun

from ltts.documents.emphasis import InlineText, rebase_spans
from ltts.documents.structures import Indentation, ParagraphFormat


def _list_style(style: str) -> str:
    if style.startswith("List Bullet"):
        return "bullet"
    if style.startswith("List Number"):
        return "number"
    return ""


def _indentation(paragraph: Paragraph, line: InlineText) -> Indentation | None:
    first_line = paragraph.paragraph_format.first_line_indent
    indentation: Indentation | None
    if first_line is not None and first_line >= 0:
        indentation = "indent" if first_line > 0 else "no-indent"
    else:
        indentation = "indent" if line.has_indent() else None
    return indentation


def formatting(paragraph: Paragraph) -> ParagraphFormat | None:
    style = (paragraph.style.name if paragraph.style is not None else "") or ""
    listing = _list_style(style)
    line = InlineText()
    for item in paragraph.iter_inner_content():
        for run in (item,) if isinstance(item, DocxRun) else item.runs:
            line.add(run.text, (bool(run.bold), bool(run.italic)))
    text, spans = line.finish()
    indentation = _indentation(paragraph, line)
    if spans or listing or indentation:
        return ParagraphFormat(text=text, spans=spans, listing=listing, indentation=indentation)
    return None


@dataclass(frozen=True)
class Run:
    text: str
    bold: bool = False
    italic: bool = False


def runs_for(text: str, fmt: ParagraphFormat) -> list[Run]:
    """Carry exact unchanged ranges forward, extending an enclosing run across a correction."""
    runs: list[Run] = []
    cursor = 0
    for start, stop, bold, italic in rebase_spans(text, fmt):
        if cursor < start:
            runs.append(Run(text[cursor:start]))
        runs.append(Run(text[start:stop], bold, italic))
        cursor = stop
    if cursor < len(text):
        runs.append(Run(text[cursor:]))
    return runs
