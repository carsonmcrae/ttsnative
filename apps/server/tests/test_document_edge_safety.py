# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify ambiguous PDF margins and normalized inline runs stay safe for narration.

Scope: Measured edge limits and preservation of authored typography across normalization.
Does NOT belong: OCR installation or user interface settings.
"""

from pathlib import Path

import pypdfium2 as pdfium
import pytest

from ltts.documents.emphasis import InlineText, rebase_spans
from ltts.documents.extract_pdf import extract_pdf_file
from ltts.documents.page_edges import margin_lines, prose_margin_lines
from ltts.documents.page_notes import LineBox
from ltts.documents.structures import ParagraphFormat
from test_document_page_notes import LIMITS, war_pdf


def test_margin_matching_needs_geometry_and_a_short_standalone_line() -> None:
    lines = ["Long prose " * 20, "Running title", "Body text.", "Page 12"]
    boxes = [LineBox(10, 780, 790), LineBox(10, 760, 770), LineBox(10, 700, 710), LineBox(10, 25, 35)]
    assert margin_lines(lines, boxes, None) == {}
    assert margin_lines(lines, boxes, (0, 800)) == {1: "header", 3: "footer"}
    assert prose_margin_lines([lines], [boxes], [(0, 800)], [{}], ["Running title"]) == [{3: "footer"}]


def test_composition_across_mark_boundaries_does_not_misplace_emphasis() -> None:
    text = InlineText()
    text.add("e", (True, False))
    text.add("\u0301lan")
    assert text.finish() == ("élan", [])


def test_deleting_a_whole_emphasized_run_does_not_leave_an_empty_span() -> None:
    original = ParagraphFormat("a bold z", [(2, 6, True, False)])
    assert list(rebase_spans("a  z", original)) == []


def test_unavailable_pdf_bounding_box_still_preserves_reading_text(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def unavailable(_: pdfium.PdfPage) -> tuple[float, float, float, float]:
        raise pdfium.PdfiumError("No page box")

    monkeypatch.setattr(pdfium.PdfPage, "get_bbox", unavailable)
    result = extract_pdf_file(war_pdf(tmp_path, [[], [], []]), "war", LIMITS)
    assert any("The war ended" in block.text for section in result.sections for block in section.blocks)
    assert not any(block.page_edge for section in result.sections for block in section.blocks)
