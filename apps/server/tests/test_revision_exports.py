# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify precise comment placement and safe conversions for historical and malformed anchors.

Scope: Physical paragraphs after edits, Word format run repair, plain Markdown and structured exports.
Does NOT belong: Testing system printers or native Google Docs authorization.
"""

from __future__ import annotations

import io

import docx
import pytest
from fastapi.testclient import TestClient

from ltts.container import Services
from ltts.documents.document_export import render
from ltts.documents.structures import ParagraphFormat
from ltts.documents.word_format import Run, formatting, runs_for
from ltts.errors import ConflictError
from test_document_edits import _book, _edit


def test_whole_paragraph_comments_follow_split_siblings_and_detach_on_deletion(
    client: TestClient, services: Services
) -> None:
    book = _book(client)
    doc = book.rsplit("/", 1)[1]
    _edit(client, book, 0, "A short start.\n\nThe other paragraph.")

    def notes() -> dict:
        return {n["body"]: n for n in client.get(book + "/comments").json()}

    def comment(body: str, paragraph: int, **choice: object) -> None:
        response = client.post(
            book + "/comments", json={"body": body, "sectionIndex": 0, "paragraphIndex": paragraph, **choice}
        )
        assert response.status_code == 201, response.text

    child = client.get(book + "/sections/0").json()["segments"][1]["paragraphIndex"]
    comment("First paragraph", 0)
    comment("Second paragraph", child)
    comment("A selected phrase", child, quote="other", quoteOffset=4, searchable=True)
    note = notes()["A selected phrase"]
    assert client.patch(book + "/comments/" + note["id"], json={"body": "Selected phrase"}).json()["searchable"]
    _edit(client, book, 1, "A much more detailed opening. It continues.")
    refreshed = notes()
    assert refreshed["Second paragraph"]["segmentIndex"] == 2 and refreshed["Selected phrase"]["segmentIndex"] == 2
    _edit(client, book, 2, "The other paragraph continues.", child)
    assert notes()["First paragraph"]["segmentIndex"] == 0
    assert notes()["Second paragraph"]["segmentIndex"] == 2
    # A native Word comment for a split sibling attaches to its actual paragraph.
    word = docx.Document(io.BytesIO(render(services.db, doc, "docx", None, include_comments=True)))
    second = next(p for p in word.paragraphs if p.text == "The other paragraph continues.")
    assert len(second._p.xpath(".//w:commentRangeStart")) == 2
    _edit(client, book, 3, "", child)
    assert notes()["Second paragraph"]["detached"] and notes()["Selected phrase"]["detached"]
    assert not notes()["First paragraph"]["detached"]
    word = docx.Document(io.BytesIO(render(services.db, doc, "docx", None, include_comments=True)))
    assert "Unattached comments" in [p.text for p in word.paragraphs]
    assert {n.text for n in word.comments} == set(notes())


def test_ambiguous_missing_and_out_of_range_comments_are_never_reassigned(
    client: TestClient, services: Services
) -> None:
    book = _book(client, "Echo echo echo.\n\nSecond.")
    doc = book.rsplit("/", 1)[1]
    base = {"body": "Keep it", "sectionIndex": 0, "paragraphIndex": 0}
    for overrides, expected in (
        ({"quote": "echo"}, "comment_anchor"),
        ({"quote": "echo", "quoteOffset": 33}, "comment_anchor"),
        ({"body": "   "}, "comment_empty"),
        ({"paragraphIndex": None, "quote": "Echo"}, "comment_anchor"),
        ({"paragraphIndex": None, "sectionIndex": 4}, "comment_anchor"),
    ):
        result = client.post(book + "/comments", json={**base, **overrides})
        assert result.status_code == 409 and result.json()["error"]["code"] == expected
    item = client.post(book + "/comments", json={**base, "quote": "echo", "quoteOffset": 5}).json()
    with services.db.connect() as conn:
        # Importing a damaged/older local annotation must retain its body and selected quotation.
        conn.execute("UPDATE document_comments SET quote_offset=500 WHERE id=?", (item["id"],))
    assert client.get(book + "/comments").json()[0]["detached"]
    word = docx.Document(io.BytesIO(render(services.db, doc, "docx", None, include_comments=True)))
    assert [n.text for n in word.comments] == ["Keep it"] and "echo" in [p.text for p in word.paragraphs]
    with pytest.raises(ConflictError, match="Choose Word"):
        render(services.db, doc, "txt", None, include_comments=True)


def test_historical_heading_and_literal_markdown(client: TestClient, services: Services) -> None:
    book = (
        "/api/documents/"
        + client.post("/api/documents/upload?filename=note.md", content=b"# First title\n\nAlpha.\n\nBeta.").json()[
            "id"
        ]
    )
    doc = book.rsplit("/", 1)[1]
    _edit(client, book, 0, "Changed title")
    _edit(client, book, 1, "Literal [link](https://example.com)\n& text.", 1)
    _edit(client, book, 2, "", 2)
    _edit(client, book, 3, "Changed again.", 1)
    assert render(services.db, doc, "md", 0).decode().count("# First title") == 1
    md = render(services.db, doc, "md", 3).decode()
    assert "# Changed title" in md and r"\[link\]\(https://example\.com\)" in md and "  \n" in md
    assert "Beta." not in md


def test_formatted_export_reopens_unequal_tables_and_prints_empty_snapshots(
    client: TestClient, services: Services
) -> None:
    raw = docx.Document()
    for pair in (["Left", "Right"], ["One", "Two", "Three"]):
        table = raw.add_table(rows=1, cols=len(pair))
        for cell, value in zip(table.rows[0].cells, pair, strict=True):
            cell.text = value
    raw.add_paragraph("After both tables.")
    buf = io.BytesIO()
    raw.save(buf)
    book = (
        "/api/documents/"
        + client.post("/api/documents/upload?filename=table.docx", content=buf.getvalue()).json()["id"]
    )
    doc = book.rsplit("/", 1)[1]
    html = render(services.db, doc, "html", None).decode()
    assert html.count("<table>") == html.count("</table>") == 2
    assert html.index("</table><p>After both tables.") > 0
    _edit(client, book, 0, "Merged row", 1)
    word = docx.Document(io.BytesIO(render(services.db, doc, "docx", None)))
    assert len(word.tables) == 1 and "Merged row" in [p.text for p in word.paragraphs]
    with services.db.connect() as conn:
        conn.execute("UPDATE documents SET sections_json='[]' WHERE id=?", (doc,))
        conn.execute("DELETE FROM segments WHERE document_id=?", (doc,))
    assert not docx.Document(io.BytesIO(render(services.db, doc, "docx", None))).paragraphs


def test_formatting_tracks_clear_ranges_and_omits_ambiguous_runs() -> None:
    fmt = ParagraphFormat("Red quiet.", [(4, 9, True, False)])
    assert runs_for("Dark red quiet.", fmt) == [Run("Dark red "), Run("quiet", True), Run(".")]
    assert runs_for("Red quite.", fmt) == [Run("Red "), Run("quite", True), Run(".")]
    assert runs_for("Gone.", fmt) == [Run("Gone.")]
    assert runs_for("Red quiet", ParagraphFormat("Red quiet", [(4, 9, True, True)]))[-1] == Run("quiet", True, True)
    word = docx.Document()
    spaced = word.add_paragraph(style="List Number")
    spaced.add_run("  Item").bold = True
    normalized = formatting(spaced)
    assert normalized and normalized.listing == "number" and normalized.text == "Item"
    assert normalized.spans == [(0, 4, True, False)]
    assert runs_for(normalized.text, normalized) == [Run("Item", bold=True)]
