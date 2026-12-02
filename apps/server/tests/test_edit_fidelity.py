# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify retained Word formatting, native review comments and synthesized cache identity.

Scope: Synthetic formatted source; edits across sections, paragraph boundaries and related audio.
Does NOT belong: Uploads to external services or human listening assessments.
"""

from __future__ import annotations

import io

import docx
from fastapi.testclient import TestClient

from ltts.app import create_app
from ltts.config import Settings
from ltts.container import Services
from ltts.documents.document_export import render
from test_document_edits import _book, _edit, _source


def test_word_styles_tables_and_explicit_native_review(settings: Settings, services: Services) -> None:
    original = docx.Document()
    original.add_heading("Field journal", level=1)
    para = original.add_paragraph()
    para.add_run("Blue ").bold = True
    para.add_run("heron").italic = True
    para.add_run(" landed.")
    original.add_paragraph("Plant count", style="List Bullet")
    table = original.add_table(rows=2, cols=2)
    for row, values in zip(table.rows, [["Bird", "Count"], ["Heron", "Three"]], strict=True):
        for cell, value in zip(row.cells, values, strict=True):
            cell.text = value
    data = io.BytesIO()
    original.save(data)
    with TestClient(
        create_app(settings, services=services), client=("127.0.0.1", 50100), headers={"X-LTTS-Client": "web"}
    ) as client:
        uploaded = client.post("/api/documents/upload?filename=field.docx", content=data.getvalue()).json()
        book = "/api/documents/" + uploaded["id"]
        _edit(client, book, 0, "Blue herons landed.", 1)
        client.post(
            book + "/comments",
            json={"sectionIndex": 0, "paragraphIndex": 1, "quote": "herons", "body": "Compare the plural."},
        )
        client.post(book + "/comments", json={"sectionIndex": 0, "body": "Section note"})
        client.post(book + "/comments", json={"sectionIndex": 0, "paragraphIndex": 3, "body": "Review column"})
        changed = _edit(client, book, 1, "Heron; Four", 4)
        assert changed["version"] == 2
        download = book + "/document-export"
        assert _source(client, book) == data.getvalue()
        plain = docx.Document(io.BytesIO(client.get(download, params={"format": "docx"}).content))
        assert not list(plain.comments)
        annotated = client.get(download, params={"format": "docx", "includeComments": "true"})
        assert annotated.status_code == 200, annotated.text
        word = docx.Document(io.BytesIO(annotated.content))
        assert [p.style.name for p in word.paragraphs] == ["Heading 1", "Normal", "List Bullet"]
        assert word.paragraphs[1].runs[0].bold
        assert any(run.italic and run.text.startswith("heron") for run in word.paragraphs[1].runs)
        assert len(word.tables) == 1 and word.tables[0].cell(1, 1).text == "Four"
        assert {note.text for note in word.comments} == {"Compare the plural.", "Section note", "Review column"}
        assert all("Compare" not in p.text for p in word.paragraphs)
        html = client.get(download, params={"format": "html"}).text
        assert "<table>" in html and "<strong>Blue </strong>" in html and "<em>heron" in html
        assert client.get(download, params={"format": "docx", "includeComments": True, "version": 0}).status_code == 409
        assert client.get(download, params={"format": "md", "includeComments": True}).status_code == 409


def test_edits_change_only_affected_narration_cache_keys(client: TestClient, services: Services) -> None:
    book = _book(client)
    doc = book.rsplit("/", 1)[1]

    def sound(index: int) -> str:
        response = client.get(book + f"/segments/{index}/audio", params={"voice": "kokoro:alpha"})
        assert response.status_code == 200, response.text
        return response.headers["X-Audio-Url"]

    first, ending = sound(0), sound(2)
    _edit(client, book, 0, "Mira waits. Bob sings.")
    assert sound(0) != first and sound(2) == ending
    assert b"Mira waits." in render(services.db, doc, "txt", None)


def test_individual_undo_preserves_disjoint_later_revisions(client: TestClient) -> None:
    book = _book(client)
    _edit(client, book, 0, "Elsa waits. Bob sings.")
    _edit(client, book, 1, "Elsa waits. Bob dances.")
    undone = client.post(book + "/edits/restore", json={"expectedVersion": 2, "editId": 1})
    assert undone.status_code == 200
    assert undone.json()["history"][0]["after"] == "Alice waits. Bob dances."
    redone = client.post(book + "/edits/restore", json={"expectedVersion": 3, "editId": 1})
    assert redone.json()["history"][0]["after"] == "Elsa waits. Bob dances."


def test_cleanup_is_restored_and_minor_corrections_keep_voice(client: TestClient, services: Services) -> None:
    book = _book(client, "Lighthouse keepers watch.\n\nAnother paragraph.")
    document = book.rsplit("/", 1)[1]
    with services.db.connect() as conn:
        conn.executemany(
            "INSERT INTO segment_annotations VALUES (?,?,?,?)",
            [
                (document, 0, "cleanup", '{"skip":"header"}'),
                (document, 0, "skip", "header"),
                (document, 0, "voice", "kokoro:alpha"),
            ],
        )
    _edit(client, book, 0, "Lighthouse keepers watched.")
    with services.db.connect() as conn:
        assert (
            conn.execute("SELECT kind FROM segment_annotations WHERE document_id=?", (document,)).fetchall()[0][0]
            == "voice"
        )
        assert not conn.execute(
            "SELECT 1 FROM segment_annotations WHERE document_id=? AND kind='cleanup'", (document,)
        ).fetchone()
    restored = client.post(book + "/edits/restore", json={"expectedVersion": 1, "editId": 1})
    assert restored.status_code == 200, restored.text
    with services.db.connect() as conn:
        assert {
            r[0] for r in conn.execute("SELECT kind FROM segment_annotations WHERE document_id=?", (document,))
        } == {"cleanup", "skip", "voice"}


def test_section_boundary_changes_carry_whole_anchors(client: TestClient) -> None:
    markdown = b"# South\n\nAlpha goes. Again tomorrow.\n\n# North\n\nBravo stays. All day."
    book = "/api/documents/" + client.post("/api/documents/upload?filename=sections.md", content=markdown).json()["id"]
    _edit(client, book, 0, "Alpha returns. Again tomorrow.", 1)
    client.post(book + "/comments", json={"sectionIndex": 0, "paragraphIndex": 1, "body": "Regional note"})
    assert client.patch(book + "/sections/1", json={"startSegment": 2}).status_code == 409
    moved = client.patch(book + "/sections/1", json={"startSegment": 1})
    assert moved.status_code == 200, moved.text
    note = client.get(book + "/comments").json()[0]
    assert note["sectionIndex"] == 1 and note["segmentIndex"] == 1 and not note["detached"]
    assert client.get(book + "/editor").json()["history"][0]["sectionIndex"] == 1
    assert client.post(book + "/edits/restore", json={"sectionIndex": 1, "expectedVersion": 1}).status_code == 200
    assert client.get(book + "/sections/1").json()["segments"][0]["text"] == "Alpha goes."
