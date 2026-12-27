# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Test manual paragraph indentation, its revision history and its independence from audio.

Scope: Changes, split and merge, undo, heading validation, and portable recovery.
Does NOT belong: Reader rendering or engine-specific timing.
"""

from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from conftest import FakeEngine, wait_job
from ltts.db import Database
from ltts.documents.repository import DocumentRepository
from ltts.recovery_portable import DATABASE
from test_document_edits import _book


def _segments(client: TestClient, book: str) -> list[dict[str, Any]]:
    response = client.get(book + "/sections/0")
    assert response.status_code == 200
    return list(response.json()["segments"])


def _indentation(client: TestClient, book: str) -> list[str | None]:
    return [segment["indentation"] for segment in _segments(client, book)]


def _save(client: TestClient, book: str, paragraph: int, text: str, **fields: object) -> dict[str, Any]:
    current = client.get(book + "/editor").json()["version"]
    response = client.post(
        book + "/edits",
        json={"expectedVersion": current, "sectionIndex": 0, "paragraphIndex": paragraph, "text": text, **fields},
    )
    assert response.status_code == 200, response.text
    return dict(response.json())


def _restore(client: TestClient, book: str, **fields: object) -> None:
    current = client.get(book + "/editor").json()["version"]
    response = client.post(book + "/edits/restore", json={"expectedVersion": current, **fields})
    assert response.status_code == 200, response.text


def test_historical_export_uses_the_indents_of_that_revision(client: TestClient) -> None:
    book = _book(client, "A short chapter.")
    _save(client, book, 0, "A short chapter.", indentation="indent")
    _save(client, book, 0, "A short chapter.", indentation="no-indent")
    url = book + "/document-export?format=html&version="
    assert '<p style="text-indent:1.5em">A short chapter.</p>' in client.get(url + "1").text
    assert '<p style="text-indent:0">A short chapter.</p>' in client.get(url + "2").text
    assert "<p>A short chapter.</p>" in client.get(url + "0").text


def test_manual_overrides_persist_and_keep_exact_audio_and_navigation(
    client: TestClient, engines: dict[str, FakeEngine]
) -> None:
    book = _book(client, "First line. Second line.\n\nThe other paragraph.")
    other = _book(client, "Another book.")
    before = _segments(client, book)
    assert _indentation(client, book) == [None, None, None]
    params = {"voice": "kokoro:alpha"}
    playback = client.get(book + "/segments/0/audio", params=params)
    bookmark = client.post(book + "/bookmarks", json={"segmentIndex": 0})
    assert bookmark.status_code == 201

    state = _save(client, book, 0, "First line. Second line.", indentation="indent")
    assert state["history"][0]["indentationChanged"]
    assert state["history"][0]["before"] == state["history"][0]["after"]
    _save(client, book, 1, "The other paragraph.", indentation="no-indent")
    assert _indentation(client, book) == ["indent", "indent", "no-indent"]
    assert _indentation(client, other) == [None]
    assert [{**row, "indentation": None} for row in _segments(client, book)] == before
    assert client.get(book + "/bookmarks").json()[0]["segmentIndex"] == 0
    current = client.get(book + "/segments/0/audio", params=params)
    assert current.headers["X-Audio-Url"] == playback.headers["X-Audio-Url"]
    assert current.content == playback.content and len(engines["kokoro"].calls) == 1

    request = {"documentId": book.rsplit("/", 1)[-1], "voiceId": params["voice"], "format": "wav"}
    first = wait_job(client, client.post("/api/exports", json=request).json()["id"])
    assert first["status"] == "succeeded"
    _save(client, book, 0, "First line. Second line.", indentation=None)
    assert _indentation(client, book) == [None, None, "no-indent"]
    second = wait_job(client, client.post("/api/exports", json=request).json()["id"])
    assert second["status"] == "succeeded"
    assert (
        client.get(f"/api/exports/{first['id']}/download").content
        == client.get(f"/api/exports/{second['id']}/download").content
    )
    assert len(engines["kokoro"].calls) == 3


def test_split_inherits_and_removal_undo_and_merge_restore_overrides(client: TestClient) -> None:
    book = _book(client, "Alpha. Bravo.\n\nTail.")
    _save(client, book, 0, "Alpha. Bravo.", indentation="indent")
    split = _save(client, book, 0, "Alpha.\n\nBravo.")
    assert _indentation(client, book) == ["indent", "indent", None]
    child = _segments(client, book)[1]["paragraphIndex"]
    adjusted = _save(client, book, child, "Bravo.", indentation="no-indent")
    removed = _save(client, book, 0, "")
    assert _indentation(client, book) == ["no-indent", None]
    _restore(client, book, editId=removed["version"])
    assert _indentation(client, book) == ["indent", "no-indent", None]
    rejected = client.post(
        book + "/edits/restore",
        json={"expectedVersion": client.get(book + "/editor").json()["version"], "editId": split["version"]},
    )
    assert rejected.json()["error"]["code"] == "indentation_overlap"
    _restore(client, book, editId=adjusted["version"])
    _restore(client, book, editId=split["version"])
    assert len({row["paragraphIndex"] for row in _segments(client, book)}) == 2
    assert _indentation(client, book) == ["indent", "indent", None]
    _restore(client, book, editId=split["version"])
    assert len({row["paragraphIndex"] for row in _segments(client, book)}) == 3


def test_later_text_edit_keeps_override_and_undoing_format_keeps_latest_text(client: TestClient) -> None:
    book = _book(client, "A beginning.\n\nThe end.")
    formatted = _save(client, book, 0, "A beginning.", indentation="indent")
    _save(client, book, 0, "A different beginning.")
    assert _indentation(client, book) == ["indent", None]
    _restore(client, book, editId=formatted["version"])
    assert _indentation(client, book) == [None, None]
    assert _segments(client, book)[0]["text"] == "A different beginning."
    _restore(client, book, editId=formatted["version"])
    assert _indentation(client, book) == ["indent", None]
    _restore(client, book)
    assert _indentation(client, book) == [None, None]
    assert _segments(client, book)[0]["text"] == "A beginning."


def test_undoing_an_indent_keeps_later_formatting_on_a_different_split_paragraph(client: TestClient) -> None:
    book = _book(client, "Alpha. Bravo.")
    _save(client, book, 0, "Alpha.\n\nBravo.")
    child = _segments(client, book)[1]["paragraphIndex"]
    first = _save(client, book, 0, "Alpha.", indentation="indent")
    _save(client, book, child, "Bravo.", indentation="no-indent")
    _restore(client, book, editId=first["version"])
    assert _indentation(client, book) == [None, "no-indent"]
    latest = _save(client, book, 0, "Alpha.", indentation="indent")
    redo = client.post(book + "/edits/restore", json={"expectedVersion": latest["version"], "editId": first["version"]})
    assert redo.json()["error"]["code"] == "indentation_overlap"


def test_headings_cannot_be_indented(client: TestClient) -> None:
    imported = client.post(
        "/api/documents/upload", params={"filename": "heading.md"}, content=b"# Chapter\n\nA paragraph."
    )
    assert imported.status_code == 201
    book = f"/api/documents/{imported.json()['id']}"
    heading = _segments(client, book)[0]
    assert heading["kind"] == "heading"
    refused = client.post(
        book + "/edits",
        json={
            "expectedVersion": 0,
            "sectionIndex": 0,
            "paragraphIndex": heading["paragraphIndex"],
            "text": heading["text"],
            "indentation": "indent",
        },
    )
    assert refused.json()["error"]["code"] == "indentation_requires_paragraph"
    assert _indentation(client, book)[0] is None


def test_restore_copy_preserves_indentation_and_history(client: TestClient) -> None:
    book = _book(client, "A paragraph.")
    _save(client, book, 0, "A paragraph.", indentation="no-indent")
    backup = client.post("/api/recovery/archives", json={"scope": "essential"})
    assert backup.status_code == 201, backup.text
    restored = client.post(f"/api/recovery/archives/{backup.json()['id']}/restore-copy")
    assert restored.status_code == 201, restored.text
    db = Database(Path(restored.json()["directory"]) / DATABASE)
    doc = book.rsplit("/", 1)[-1]
    assert DocumentRepository(db).section(doc, 0).segments[0].indentation == "no-indent"
    with db.connect() as conn:
        row = conn.execute("SELECT before_indents, after_indents FROM paragraph_edits WHERE document_id=?", (doc,))
        assert tuple(row.fetchone()) == ("[null]", '["no-indent"]')


@pytest.mark.parametrize("extension", ["md", "txt", "html", "docx"])
def test_indentation_survives_export_and_reimport(client: TestClient, extension: str) -> None:
    book = _book(client, "The first paragraph.\n\nThe second paragraph.")
    _save(client, book, 0, "The first paragraph.", indentation="indent")
    _save(client, book, 1, "The second paragraph.", indentation="no-indent")
    export = client.get(book + "/document-export", params={"format": extension})
    assert export.status_code == 200
    uploaded = client.post(
        "/api/documents/upload", params={"filename": f"corrected.{extension}"}, content=export.content
    )
    assert uploaded.status_code == 201, uploaded.text
    copy = f"/api/documents/{uploaded.json()['id']}"
    paragraphs = [part for part in _segments(client, copy) if part["text"].startswith("The ")]
    no_indent = "no-indent" if extension in {"html", "docx"} else None
    assert [(part["text"], part["indentation"]) for part in paragraphs] == [
        ("The first paragraph.", "indent"),
        ("The second paragraph.", no_indent),
    ]


def test_restoring_imported_markdown_preserves_its_original_indent(client: TestClient) -> None:
    upload = client.post(
        "/api/documents/upload", params={"filename": "prose.md"}, content="> \u2003A quoted paragraph.".encode()
    )
    assert upload.status_code == 201
    book = f"/api/documents/{upload.json()['id']}"
    assert _indentation(client, book) == ["indent"]
    _save(client, book, 0, "A changed paragraph.", indentation="no-indent")
    assert _indentation(client, book) == ["no-indent"]
    _restore(client, book)
    assert _indentation(client, book) == ["indent"]
    assert _segments(client, book)[0]["text"] == "A quoted paragraph."
