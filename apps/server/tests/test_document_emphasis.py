# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify authored emphasis stays aligned with reading text.

Scope: Imported ranges, sentence and line boundaries, and edits and undo.
Does NOT belong: Engine delivery or audio exports.
"""

import io
import json

import docx
import pytest
from fastapi.testclient import TestClient

from builders import make_epub
from ltts.container import Services
from ltts.documents.extract_markdown import markdown_to_extraction
from ltts.documents.segmenter import segment_extraction


def _source(extension: str) -> bytes:
    html = "<p>Is that   <strong>your <em>book</em></strong>? <i>Mine</i> is red.</p>"
    if extension == "md":
        return b"Is that   **your *book***? *Mine* is red."
    if extension == "html":
        return ("<html><body>" + html + "</body></html>").encode()
    if extension == "epub":
        return make_epub([("Proof", html)])
    word = docx.Document()
    paragraph = word.add_paragraph("Is that   ")
    paragraph.add_run("your ").bold = True
    nested = paragraph.add_run("book")
    nested.bold = nested.italic = True
    paragraph.add_run("? ")
    paragraph.add_run("Mine").italic = True
    paragraph.add_run(" is red.")
    data = io.BytesIO()
    word.save(data)
    return data.getvalue()


def _read_emphasis(services: Services, document: str) -> list[tuple[str, list[tuple[str, bool, bool]]]]:
    with services.db.connect() as conn:
        return [
            (
                row["text"],
                [
                    (row["text"][start:end].strip(), bold, italic)
                    for start, end, bold, italic in json.loads(row["emphasis_json"])
                ],
            )
            for row in conn.execute(
                "SELECT text, emphasis_json FROM segments WHERE document_id=? AND kind='paragraph' ORDER BY idx",
                (document,),
            )
        ]


@pytest.mark.parametrize("extension", ["md", "html", "epub", "docx"])
def test_import_keeps_only_authored_ranges(client: TestClient, services: Services, extension: str) -> None:
    uploaded = client.post(f"/api/documents/upload?filename=proof.{extension}", content=_source(extension))
    assert uploaded.status_code == 201, uploaded.text
    assert _read_emphasis(services, uploaded.json()["id"]) == [
        ("Is that your book?", [("your", True, False), ("book", True, True)]),
        ("Mine is red.", [("Mine", False, True)]),
    ]


def test_markup_can_cross_sentence_and_line_boundaries() -> None:
    extraction = markdown_to_extraction("**Go now. Keep moving.\nThen wait.**", None)
    segments, _ = segment_extraction(extraction)
    assert [(s.text, s.boundary, s.emphasis) for s in segments] == [
        ("Go now.", "sentence", [(0, 7, True, False)]),
        ("Keep moving.", "line", [(0, 12, True, False)]),
        ("Then wait.", "section", [(0, 10, True, False)]),
    ]


def test_split_paragraph_and_undo_retain_authored_ranges(client: TestClient, services: Services) -> None:
    uploaded = client.post("/api/documents/upload?filename=proof.md", content=_source("md"))
    assert uploaded.status_code == 201, uploaded.text
    document = uploaded.json()["id"]
    url = f"/api/documents/{document}/edits"
    original = _read_emphasis(services, document)
    edit = client.post(
        url,
        json={
            "sectionIndex": 0,
            "paragraphIndex": 0,
            "expectedVersion": 0,
            "text": "Is that your book?\n\nMine is red.",
        },
    )
    assert edit.status_code == 200, edit.text
    assert _read_emphasis(services, document) == original
    split = client.get(f"/api/documents/{document}/sections/0").json()["segments"]
    assert split[0]["paragraphIndex"] != split[1]["paragraphIndex"]
    undo = client.post(url + "/restore", json={"expectedVersion": 1, "editId": 1})
    assert undo.status_code == 200, undo.text
    assert _read_emphasis(services, document) == original
