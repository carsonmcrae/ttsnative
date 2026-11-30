# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify reviewed PDF ranges, corrections and library storage through the document API.

Scope: Preview only the selected pages, retain a bounded pending review, store edited text once and
keep the uploaded PDF temporary. Does NOT belong: Tesseract execution tests (``test_pdf_ocr.py``).
"""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from builders import make_pdf
from ltts.app import create_app
from ltts.config import Settings
from ltts.container import Services
from ltts.documents import extract_pdf, service

PREVIEW = "/api/documents/ocr-preview"


@pytest.fixture
def client(settings: Settings, services: Services) -> Iterator[TestClient]:
    app = create_app(settings, services=services)
    with TestClient(app, client=("127.0.0.1", 50000), headers={"X-LTTS-Client": "web"}) as local:
        yield local


def test_preview_scans_only_the_requested_pages_and_imports_edits(
    client: TestClient, settings: Settings, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(extract_pdf, "find_tesseract", lambda: tmp_path / "tesseract")

    def recognize(_executable, _pdf, indices, **_limits):  # type: ignore[no-untyped-def]
        assert indices == [1, 2]
        return {1: ["Recogmized sentence from page two."], 2: ["Some text from page three."]}

    monkeypatch.setattr(extract_pdf, "read_scanned_pages", recognize)
    pdf = make_pdf([[], [], []], image_only=True)
    response = client.post(PREVIEW, params={"filename": "scan.pdf", "firstPage": 2}, content=pdf)
    assert response.status_code == 200, response.text
    preview = response.json()
    assert preview["pageCount"] == 3 and [page["page"] for page in preview["pages"]] == [2, 3]
    assert preview["pages"][0]["text"] == "Recogmized sentence from page two."
    assert "Used text recognition" in preview["warnings"][0]
    assert client.get("/api/documents").json() == []
    assert not list(settings.path("tmp").glob("*.upload"))
    commit = {"previewId": preview["id"], "pages": ["Corrected sentence from page two.", ""]}
    invalid = client.post(f"{PREVIEW}/commit", json={**commit, "pages": ["Wrong page count."]})
    assert invalid.json()["error"]["code"] == "pdf_preview_pages"
    empty = client.post(f"{PREVIEW}/commit", json={**commit, "pages": ["", " "]})
    assert empty.json()["error"]["code"] == "empty_document"
    saved = client.post(f"{PREVIEW}/commit", json=commit)
    assert saved.status_code == 201, saved.text
    document = saved.json()
    assert document["filename"] == "scan.pdf" and document["sizeBytes"] == len(pdf)
    assert [(section["title"], section["page"]) for section in document["sections"]] == [("Page 2", 2)]
    section = client.get(f"/api/documents/{document['id']}/sections/0").json()
    assert section["segments"][0]["text"] == "Corrected sentence from page two."
    repeated = client.post(f"{PREVIEW}/commit", json=commit)
    assert repeated.json()["error"]["code"] == "pdf_preview_expired"


@pytest.mark.parametrize(
    ("first", "last", "code"), [(5, 3, "pdf_preview_range"), (1, 25, "ocr_page_limit"), (1, 27, "pdf_preview_range")]
)
def test_preview_validates_range(client: TestClient, first: int, last: int, code: str) -> None:
    pdf = make_pdf([["This page has a native text layer."]] * 25)
    failed = client.post(PREVIEW, params={"filename": "book.pdf", "firstPage": first, "lastPage": last}, content=pdf)
    assert failed.status_code == 422 and failed.json()["error"]["code"] == code
    assert client.get("/api/documents").json() == []


def test_preview_retains_only_recent_source_references(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(service, "_RECENT_PREVIEWS", 1)
    pdf = make_pdf([["This page has a native text layer."]] * 25)
    previous = client.post(PREVIEW, params={"filename": "book.pdf", "lastPage": 1}, content=pdf).json()
    preview = client.post(PREVIEW, params={"filename": "book.pdf"}, content=pdf).json()
    assert [page["page"] for page in preview["pages"]] == list(range(1, 21))
    expired = client.post(f"{PREVIEW}/commit", json={"previewId": previous["id"], "pages": ["My edit."]})
    assert expired.status_code == 409


def test_preview_refuses_non_pdf_and_limits_edited_text(client: TestClient) -> None:
    other = client.post(PREVIEW, params={"filename": "notes.txt"}, content=b"Only text here.")
    assert other.status_code == 422 and other.json()["error"]["code"] == "pdf_required"
    pdf = make_pdf([["The slide has a text layer."]])
    preview = client.post(PREVIEW, params={"filename": "book.pdf"}, content=pdf).json()
    refused = client.post(f"{PREVIEW}/commit", json={"previewId": preview["id"], "pages": ["x" * 2_000_001]})
    assert refused.status_code == 422 and refused.json()["error"]["code"] == "text_limit"


def test_preview_allows_correcting_a_page_with_a_short_text_layer(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(extract_pdf, "find_tesseract", lambda: None)
    pdf = make_pdf([["Cover"], ["The second page. A substantial sentence."]])
    response = client.post(PREVIEW, params={"filename": "book.pdf", "lastPage": 1}, content=pdf)
    assert response.status_code == 200
    assert response.json()["pages"] == [{"page": 1, "text": "Cover"}]
    assert "had little or no readable text" in response.json()["warnings"][0]


def test_legacy_network_mode_cannot_preview_or_commit_pdf_pages(settings: Settings, services: Services) -> None:
    token = "t" * 32
    network = settings.model_copy(update={"allow_network": True, "access_token": token, "host": "0.0.0.0"})  # noqa: S104
    app = create_app(network, services=services)
    headers = {"X-LTTS-Client": "web", "Authorization": f"Bearer {token}"}
    with TestClient(app, client=("192.168.1.50", 50000), headers=headers) as remote:
        attempted = remote.post(PREVIEW, params={"filename": "scan.pdf"}, content=b"%PDF-")
        commit = remote.post(f"{PREVIEW}/commit", json={"previewId": "a" * 32, "pages": ["Edit."]})
    for response in (attempted, commit):
        assert response.status_code == 403 and response.json()["error"]["code"] == "local_only"
