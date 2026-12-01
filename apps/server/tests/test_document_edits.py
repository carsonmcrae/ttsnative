# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Exercise document revisions, selected-text comments and local versioned exports.

Scope: Fresh synthetic data, exact original bytes, safe re-anchoring and conflicts, FTS updates,
round trips and privacy of generated text. No user library, models or network is required.
Does NOT belong: Visual editing controls or measuring voice quality.
"""

from __future__ import annotations

import io
from pathlib import Path
from zipfile import ZipFile

import docx
import pytest
from fastapi.testclient import TestClient

from ltts.container import Services

ORIGINAL = "Alice waits. Bob sings.\n\nA separate ending."
FIXTURES = Path(__file__).resolve().parents[3] / "tests/fixtures/documents"


def _book(client: TestClient, text: str = ORIGINAL) -> str:
    result = client.post("/api/documents/text", json={"title": "Synthetic verse", "text": text})
    assert result.status_code == 201, result.text
    return "/api/documents/" + result.json()["id"]


def _edit(client: TestClient, book: str, version: int, text: str, paragraph: int = 0) -> dict:
    response = client.post(
        book + "/edits", json={"sectionIndex": 0, "paragraphIndex": paragraph, "expectedVersion": version, "text": text}
    )
    assert response.status_code == 200, response.text
    return response.json()


def _source(client: TestClient, book: str) -> bytes:
    response = client.get(book + "/document-export", params={"format": "source"})
    assert response.status_code == 200, response.text
    assert int(response.headers["Content-Length"]) == len(response.content)
    return response.content


def test_edit_resegments_reanchors_and_preserves_audio_input(client: TestClient, services: Services) -> None:
    book = _book(client)
    doc_id = book.rsplit("/", 1)[1]
    assert client.get(book + "/editor").json() == {"version": 0, "hasSource": True, "history": []}
    assert client.post(book + "/bookmarks", json={"segmentIndex": 2, "note": "End bookmark"}).status_code == 201
    services.document_repo.save_progress(doc_id, 2, None)
    client.post(
        book + "/comments", json={"sectionIndex": 0, "paragraphIndex": 0, "quote": "Bob sings.", "body": "Private note"}
    )
    changes = _edit(client, book, 0, "Alice waits.\n\nNow she leaps. Bob sings.")
    assert changes["version"] == 1 and changes["history"][0]["before"] == "Alice waits. Bob sings."
    segments = client.get(book + "/sections/0").json()["segments"]
    assert [row["text"] for row in segments] == ["Alice waits.", "Now she leaps.", "Bob sings.", "A separate ending."]
    assert len({row["paragraphIndex"] for row in segments}) == 3
    assert client.get(book + "/bookmarks").json()[0]["segmentIndex"] == 3
    assert services.document_repo.summary(doc_id).progress.segment_index == 3
    assert client.get(book + "/comments").json()[0]["segmentIndex"] == 2
    assert services.document_repo.segment(doc_id, 1)[0] == "Now she leaps."
    assert client.get(book + "/search", params={"q": "leaps"}).json()["total"] == 1
    assert any(hit["documentId"] == doc_id for hit in client.get("/api/discovery/search?q=leaps").json()["hits"])
    _edit(client, book, 1, "Now she flies. Bob sings.", segments[1]["paragraphIndex"])
    assert services.document_repo.segment(doc_id, 0)[0] == "Alice waits."
    assert _source(client, book) == ORIGINAL.encode()
    request = {"sectionIndex": 0, "paragraphIndex": 0, "expectedVersion": 0, "text": "Stale"}
    assert client.post(book + "/edits", json=request).status_code == 409
    assert client.get(book + "/editor").json()["version"] == 2


def test_comments_orphan_visibly_and_search_only_after_opt_in(client: TestClient) -> None:
    book = _book(client)
    payload = {"body": "private sailcloth", "sectionIndex": 0, "paragraphIndex": 0, "quote": "Alice"}
    created = client.post(book + "/comments", json=payload)
    assert created.status_code == 201
    note = created.json()
    url = book + "/comments/" + note["id"]
    assert not [x for x in client.get("/api/discovery/search?q=sailcloth").json()["hits"] if x["kind"] == "comment"]
    updated = client.patch(url, json={"body": "indexed sailcloth", "searchable": True}).json()
    assert updated["createdAt"] == note["createdAt"] and updated["updatedAt"]
    assert any(x["id"] == note["id"] for x in client.get("/api/discovery/search?q=sailcloth").json()["hits"])
    _edit(client, book, 0, "Carla waits. Bob sings.")
    changed = client.get(book + "/comments").json()[0]
    assert changed["detached"] and changed["segmentIndex"] is None and changed["quote"] == "Alice"
    assert b"sailcloth" not in client.get(book + "/document-export?format=txt").content
    assert client.delete(url).status_code == 204 and client.get(book + "/comments").json() == []
    assert client.patch(url, json={"body": "Gone"}).status_code == 404


def test_undo_redo_restore_and_private_versioned_exports(client: TestClient) -> None:
    book = _book(client)
    _edit(client, book, 0, "First correction.")
    _edit(client, book, 1, "Other correction.", 1)
    url = book + "/edits/restore"
    restored = client.post(url, json={"expectedVersion": 2, "editId": 1}).json()
    assert restored["version"] == 3 and not restored["history"][-1]["active"]
    redone = client.post(url, json={"expectedVersion": 3, "editId": 1}).json()
    assert redone["version"] == 4 and redone["history"][-1]["active"]
    first = client.get(book + "/document-export?format=docx&version=1").content
    word = docx.Document(io.BytesIO(first))
    text = [p.text for p in word.paragraphs]
    assert "First correction." in text and "A separate ending." in text and "Other correction." not in text
    assert all("comment" not in name for name in ZipFile(io.BytesIO(first)).namelist())
    assert b"Alice waits" in client.get(book + "/document-export?format=txt&version=0").content
    assert client.get(book + "/document-export?format=txt&version=40").status_code == 404
    assert client.get(book + "/document-export?format=source&version=1").status_code == 409
    assert client.post(url, json={"expectedVersion": 4, "sectionIndex": 0}).status_code == 200
    assert (
        client.get(book + "/document-export?format=txt").content
        == client.get(book + "/document-export?format=txt&version=0").content
    )


def test_ambiguous_anchors_roll_back_the_entire_edit(client: TestClient) -> None:
    book = _book(client)
    assert client.post(book + "/bookmarks", json={"segmentIndex": 1}).status_code == 201
    edit = {"expectedVersion": 0, "sectionIndex": 0, "paragraphIndex": 0, "text": "Other words."}
    failed = client.post(book + "/edits", json=edit)
    assert failed.status_code == 409 and failed.json()["error"]["code"] == "edit_anchor_conflict"
    assert client.get(book + "/editor").json()["history"] == []
    assert client.get(book + "/sections/0").json()["segments"][1]["text"] == "Bob sings."


@pytest.mark.parametrize("filename", ["sample.txt", "sample.md", "sample.epub", "sample.docx", "sample.pdf"])
def test_original_file_and_word_round_trip(client: TestClient, filename: str) -> None:
    raw = (FIXTURES / filename).read_bytes()
    upload = client.post("/api/documents/upload", params={"filename": filename}, content=raw)
    assert upload.status_code == 201, upload.text
    book = "/api/documents/" + upload.json()["id"]
    assert _source(client, book) == raw
    first = client.get(book + "/sections/0").json()["segments"][0]
    _edit(client, book, 0, "A synthetic round trip.", first["paragraphIndex"])
    converted = client.get(book + "/document-export?format=docx")
    assert "A synthetic round trip." in [p.text for p in docx.Document(io.BytesIO(converted.content)).paragraphs]
    reopened = client.post("/api/documents/upload?filename=edited.docx", content=converted.content)
    assert reopened.status_code == 201
    assert client.get("/api/documents/" + reopened.json()["id"] + "/search?q=synthetic").json()["total"] > 0


def test_untrusted_text_in_printable_versions_and_deleted_paragraphs(client: TestClient) -> None:
    book = _book(client)
    _edit(client, book, 0, "<script>alert(1)</script> & café.")
    preview = client.get(book + "/document-export?format=html").text
    assert "&lt;script&gt;" in preview and "<script>" not in preview and "café" in preview
    _edit(client, book, 1, "")
    assert client.get(book + "/sections/0").json()["segments"][0]["text"] == "A separate ending."
    assert client.post(book + "/edits/restore", json={"expectedVersion": 2}).status_code == 200
    assert client.get(book + "/sections/0").json()["segments"][0]["text"] == "Alice waits."
