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

from ltts.documents.normalize import clean_inline
from ltts.documents.structures import ParagraphFormat


def _list_style(style: str) -> str:
    if style.startswith("List Bullet"):
        return "bullet"
    if style.startswith("List Number"):
        return "number"
    return ""


def formatting(paragraph: Paragraph) -> ParagraphFormat | None:
    text = paragraph.text
    style = (paragraph.style.name if paragraph.style is not None else "") or ""
    listing = _list_style(style)
    spans: list[tuple[int, int, bool, bool]] = []
    # Runs do not include nested hyperlink content. Use offsets only when the concatenated text
    # is demonstrably the same reading text, with no whitespace normalization shifting an offset.
    runs = paragraph.runs
    if text == clean_inline(text) and "".join(run.text for run in runs) == text:
        offset = 0
        for run in runs:
            end = offset + len(run.text)
            if end > offset and (run.bold or run.italic):
                spans.append((offset, end, bool(run.bold), bool(run.italic)))
            offset = end
    if spans or listing:
        return ParagraphFormat(text=clean_inline(text), spans=spans, listing=listing)
    return None


@dataclass(frozen=True)
class Run:
    text: str
    bold: bool = False
    italic: bool = False


def runs_for(text: str, fmt: ParagraphFormat) -> list[Run]:
    """Carry exact unchanged ranges forward, extending an enclosing run across a correction."""
    from ltts.documents.comments import changes

    left, right = changes(fmt.text, text)
    end = len(fmt.text) - right
    delta = len(text) - len(fmt.text)
    runs: list[Run] = []
    cursor = 0
    for old_start, old_stop, bold, italic in fmt.spans:
        start, stop = old_start, old_stop
        if start >= end:
            start, stop = start + delta, stop + delta
        elif stop > left:
            if start > left or stop < end:
                continue
            stop += delta
        if cursor < start:
            runs.append(Run(text[cursor:start]))
        runs.append(Run(text[start:stop], bold, italic))
        cursor = stop
    if cursor < len(text):
        runs.append(Run(text[cursor:]))
    return runs
