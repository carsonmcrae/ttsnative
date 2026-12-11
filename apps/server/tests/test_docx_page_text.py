# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify that Word section page text can be included or skipped during narration.

Scope: Authored DOCX relationships, inherited page text, cached page fields, and reader settings.
Does NOT belong: Infer running headers from PDF geometry or plain body text.
"""

from io import BytesIO
from pathlib import Path

import docx
import pytest
from docx.document import Document
from docx.enum.section import WD_HEADER_FOOTER
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.oxml.xmlchemy import BaseOxmlElement
from docx.shared import Inches
from fastapi.testclient import TestClient

from ltts.documents.extract_docx import extract_docx_file
from ltts.documents.structures import ExtractionLimits
from test_document_cleanup_api import skips
from test_ignored_text import _put, _target

LIMITS = ExtractionLimits(1_000_000, 50, 500, 20 * 1024 * 1024, 200)


def _write(document: Document, path: Path) -> Path:
    document.save(str(path))
    return path


def _field(number: str) -> BaseOxmlElement:
    field = OxmlElement("w:fldSimple")
    field.set(qn("w:instr"), "PAGE")
    run = OxmlElement("w:r")
    text = OxmlElement("w:t")
    text.text = number
    run.append(text)
    field.append(run)
    return field


@pytest.mark.parametrize("different_even", [False, True])
def test_authored_running_text_respects_sections_and_active_variants(tmp_path: Path, different_even: bool) -> None:
    document = docx.Document()
    document.settings.odd_and_even_pages_header_footer = different_even
    first = document.sections[0]
    first.header.paragraphs[0].text = "The Lightkeeper."
    first.even_page_header.paragraphs[0].text = "Even running title."
    first.first_page_header.paragraphs[0].text = "First-page title."
    _footer_gallery(first.footer.paragraphs[0]._p)
    document.add_heading("Harbour", level=1)
    body = document.add_paragraph("The Lightkeeper.")
    body.runs[0].bold = True
    second = document.add_section()
    second.different_first_page_header_footer = True
    table = second.footer
    table.is_linked_to_previous = False
    table.add_table(1, 2, Inches(4)).rows[0].cells[0].paragraphs[0]._p.append(_field("7"))
    document.add_heading("The arrival", level=1)
    document.add_paragraph("The boat arrived.")
    result = extract_docx_file(_write(document, tmp_path / "book.docx"), None, LIMITS)
    assert [section.title for section in result.sections] == ["Harbour", "The arrival"]
    opening, arrival = [section.blocks for section in result.sections]
    main = [("Harbour", None), ("The Lightkeeper.", "header")]
    if different_even:
        main.append(("Even running title.", "header"))
    assert [(block.text, block.furniture) for block in opening] == [
        *main,
        ("The Lightkeeper.", None),
        ("Page 5", "footer"),
    ]
    assert [(block.text, block.furniture) for block in arrival] == [
        ("The arrival", None),
        ("First-page title.", "header"),
        ("The boat arrived.", None),
        ("7", "footer"),
    ]
    assert opening[-2].emphasis == [(0, len("The Lightkeeper."), True, False)]
    assert result.formatting[len(opening) + len(arrival) - 1].cells == ["7", ""]
    assert all(block.page_edge is None for section in result.sections for block in section.blocks)


def _footer_gallery(paragraph: BaseOxmlElement) -> None:
    text = OxmlElement("w:r")
    label = OxmlElement("w:t")
    label.set(qn("xml:space"), "preserve")
    label.text = "Page "
    text.append(label)
    container = paragraph.getparent()
    section = OxmlElement("w:sdt")
    content = OxmlElement("w:sdtContent")
    inline = OxmlElement("w:sdt")
    inline_content = OxmlElement("w:sdtContent")
    paragraph.append(inline)
    inline.append(inline_content)
    inline_content.extend([text, _field("5")])
    container.append(section)
    section.append(content)
    content.append(paragraph)


def test_damaged_and_external_page_relationships_do_not_mask_author_text(tmp_path: Path) -> None:
    document = docx.Document()
    document.add_paragraph("The styled body remains.", style="Header")
    part = document.part
    section = document.sections[0]._sectPr
    outside = part.relate_to("https://example.invalid/word-header.xml", RT.HEADER, is_external=True)
    section.add_headerReference(WD_HEADER_FOOTER.PRIMARY, outside)
    section.add_footerReference(WD_HEADER_FOOTER.PRIMARY, "rId999")
    result = extract_docx_file(_write(document, tmp_path / "relations.docx"), None, LIMITS)
    assert [(block.text, block.furniture) for block in result.sections[0].blocks] == [
        ("The styled body remains.", None)
    ]


def test_optional_word_section_properties_leave_body_intact(tmp_path: Path) -> None:
    document = docx.Document()
    document.add_paragraph("Content without page definitions.")
    section = document.sections[0]._sectPr
    section.getparent().remove(section)
    result = extract_docx_file(_write(document, tmp_path / "body.docx"), None, LIMITS)
    assert [(block.text, block.furniture) for block in result.sections[0].blocks] == [
        ("Content without page definitions.", None)
    ]


def _upload(client: TestClient, document: Document) -> str:
    stream = BytesIO()
    document.save(stream)
    response = client.post("/api/documents/upload", params={"filename": "author.docx"}, content=stream.getvalue())
    assert response.status_code == 201, response.text
    return response.json()["id"]


def test_docx_page_cleanup_only_changes_authored_page_text(client: TestClient) -> None:
    document = docx.Document()
    document.add_paragraph("Same wording.", style="Header")
    document.add_paragraph("A separate paragraph.")
    plain = _upload(client, document)
    plain_settings = client.get(f"/api/documents/{plain}/page-cleanup").json()
    assert plain_settings["available"] is False
    document.sections[0].header.paragraphs[0].text = "Same wording."
    document.sections[0].footer.paragraphs[0].text = "An authored footer."
    book = _upload(client, document)
    route = f"/api/documents/{book}/page-cleanup"
    settings = client.get(route).json()
    assert settings == {
        "available": True,
        "enabled": True,
        "phrases": [],
        "canMatchPhrases": False,
        "detectedCount": 2,
        "matchedCount": 0,
    }
    assert skips(client, book) == {0: "header", 3: "footer"}
    spoken = client.put(route, json={"enabled": False, "phrases": []})
    assert spoken.status_code == 200 and skips(client, book) == {}
    assert (
        _put(client, f"/api/documents/{book}", _target(1, "Same wording.", 0, len("Same wording."))).status_code == 200
    )
    hidden = client.put(route, json={"enabled": True, "phrases": []})
    assert hidden.status_code == 200
    assert skips(client, book) == {0: "header", 1: "manual", 3: "footer"}
    assert client.put(route, json={"enabled": False, "phrases": []}).status_code == 200
    assert skips(client, book) == {1: "manual"}
