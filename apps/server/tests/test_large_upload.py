# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Exercise local decisions for large raw file uploads.

Scope: Review, selection, integrity, host policy, source retention and local revisions.
Does NOT belong: Archive parser internals or real library data.
"""

from hashlib import sha256
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from builders import make_docx, make_epub
from ltts.config import Settings
from ltts.container import Services

UPLOAD = "/api/documents/upload?filename=chapter."
TEXT = b"A short sentence. " * 90


def test_review_and_select_sections(loopback_client: TestClient, settings: Settings) -> None:
    client = loopback_client
    settings.max_text_chars = 1000
    titles = ["First", "Middle", "Last"]
    book = make_epub([(name, f"<p>{TEXT.decode()}</p>") for name in titles])
    url = UPLOAD + "epub"
    assert client.post(url, content=book).status_code == 422
    response = client.post(url + "&largeText=review", content=book)
    assert response.status_code == 200
    notice = response.json()
    assert notice["characters"] > 4500
    assert notice["threshold"] == 1000
    assert notice["chapters"] == titles
    assert notice["digest"] == sha256(book).hexdigest()
    confirmed = url + "&largeText=" + notice["digest"]
    assert client.post(confirmed, content=TEXT).status_code == 409
    for invalid in (
        url + "&epubSections=111",
        url + "&largeText=review&epubSections=111",
        confirmed + "&epubSections=000",
        confirmed + "&epubSections=1",
    ):
        assert client.post(invalid, content=book).json()["error"]["code"] == "invalid_chapters"
    assert client.get("/api/documents").json() == []
    assert not list(settings.path("tmp").glob("*.upload"))
    subset = client.post(confirmed + "&epubSections=101", content=book)
    assert subset.status_code == 201, subset.text
    document = subset.json()
    assert [section["title"] for section in document["sections"]] == ["First", "Last"]
    assert "2 of 3" in document["warnings"][-1]
    path = "/api/documents/" + document["id"]
    assert client.get(path + "/document-export?format=source").content == book
    edit = {"sectionIndex": 0, "paragraphIndex": 0, "expectedVersion": 0, "text": "A longer heading."}
    assert client.post(path + "/edits", json=edit).status_code == 200
    assert client.post(path + "/edits/restore", json={"expectedVersion": 1}).status_code == 200
    assert client.get(path).json()["charCount"] == document["charCount"]
    assert client.post(confirmed, content=book).json()["sectionCount"] == 3


def test_measured_word_file_offers_whole_document(client: TestClient, settings: Settings, tmp_path: Path) -> None:
    settings.max_text_chars = 1000
    source = make_docx(tmp_path / "notes.docx", [("Normal", TEXT.decode())]).read_bytes()
    url = UPLOAD + "docx&largeText="
    notice = client.post(url + "review", content=source).json()
    assert notice["characters"] == len(TEXT.strip())
    assert notice["chapters"] == []
    assert client.post(url + notice["digest"], content=source).status_code == 201


def test_review_early_text_stop(client: TestClient, settings: Settings) -> None:
    settings.max_text_chars = 1000
    url = UPLOAD + "txt&largeText="
    notice = client.post(url + "review", content=TEXT).json()
    assert notice["characters"] is None and notice["chapters"] == []
    assert client.post(url + notice["digest"] + "&epubSections=1", content=TEXT).status_code == 409
    assert client.post(url + notice["digest"], content=TEXT).json()["charCount"] > 1000
    assert client.post(url + "review", content=b"    ").status_code == 422
    assert client.post(url + "review", content=b"Short.").status_code == 201


def test_remote_cannot_grant_large_import(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    services.settings.max_text_chars = 1000
    document = client.post(UPLOAD + "txt", content=b"Small.").json()
    monkeypatch.setattr("ltts.storage_router.local_peer", lambda *_: False)
    monkeypatch.setattr("ltts.documents.edit_router.local_peer", lambda *_: False)
    for mode in ("review", sha256(TEXT).hexdigest()):
        response = client.post(UPLOAD + "txt&largeText=" + mode, content=TEXT)
        assert response.status_code == 403
    edit = {"sectionIndex": 0, "paragraphIndex": 0, "expectedVersion": 0, "text": TEXT.decode()}
    assert client.post("/api/documents/" + document["id"] + "/edits", json=edit).json()["error"]["code"] == "text_limit"
