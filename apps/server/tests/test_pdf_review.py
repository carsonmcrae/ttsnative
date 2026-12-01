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
    assert "Used text recognition" in document["warnings"][0]
    assert [(section["title"], section["page"]) for section in document["sections"]] == [("Page 2", 2)]
    section = client.get(f"/api/documents/{document['id']}/sections/0").json()
    assert section["segments"][0]["text"] == "Corrected sentence from page two."
    export = f"/api/documents/{document['id']}/document-export"
    assert client.get(export, params={"format": "source"}).content == pdf
    assert "Corrected sentence from page two." in client.get(export, params={"format": "txt"}).text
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


def test_reviewed_ranges_save_large_pdf_once_in_original_order(client: TestClient) -> None:
    pdf = make_pdf([[f"Page {page} contains an original native sentence."] for page in range(1, 24)])
    late = _preview(client, pdf, 21, 23)
    early = _preview(client, pdf, 1, 20)
    edited_late = {
        "previewId": late["id"],
        "pages": ["Edited twenty-one.", "Edited twenty-two.", "Edited twenty-three."],
    }
    edited_early = {"previewId": early["id"], "pages": [f"Edited page {page}." for page in range(1, 21)]}
    saved = client.post(f"{PREVIEW}/commit", json={**edited_late, "additionalRanges": [edited_early]})
    assert saved.status_code == 201, saved.text
    doc = saved.json()
    assert doc["pageCount"] == 23
    assert [section["page"] for section in doc["sections"]] == list(range(1, 24))
    assert doc["filename"] == "book.pdf" and doc["sizeBytes"] == len(pdf)
    for index, expected in [(0, "Edited page 1."), (22, "Edited twenty-three.")]:
        section = client.get(f"/api/documents/{doc['id']}/sections/{index}").json()
        assert section["segments"][0]["text"] == expected
    assert len(client.get("/api/documents").json()) == 1
    for edited in (edited_early, edited_late):
        replay = client.post(f"{PREVIEW}/commit", json=edited)
        assert replay.status_code == 409 and replay.json()["error"]["code"] == "pdf_preview_expired"


def _preview(client: TestClient, pdf: bytes, first: int, last: int) -> dict[str, object]:
    response = client.post(PREVIEW, params={"filename": "book.pdf", "firstPage": first, "lastPage": last}, content=pdf)
    assert response.status_code == 200, response.text
    payload: dict[str, object] = response.json()
    return payload


def test_mixed_sources_or_overlaps_never_consume_pending_ranges_or_save_partial_documents(client: TestClient) -> None:
    pdf = make_pdf([["Native sentence with enough characters to skip OCR."]] * 3)
    other_bytes = pdf + b"\n% Different source with the same filename.\n"
    primary = {"previewId": _preview(client, pdf, 1, 1)["id"], "pages": ["First edit."]}
    valid = {"previewId": _preview(client, pdf, 3, 3)["id"], "pages": ["Third edit."]}
    different = {"previewId": _preview(client, other_bytes, 3, 3)["id"], "pages": ["Different source."]}
    overlap = {"previewId": _preview(client, pdf, 1, 2)["id"], "pages": ["Duplicate.", "Second edit."]}
    for additional, code in [
        (different, "pdf_preview_source"),
        (overlap, "pdf_preview_overlap"),
        ({**valid, "pages": ["Too many.", "Too many."]}, "pdf_preview_pages"),
        ({"previewId": "e" * 32, "pages": ["Expired."]}, "pdf_preview_expired"),
        (primary, "pdf_preview_overlap"),
    ]:
        failed = client.post(f"{PREVIEW}/commit", json={**primary, "additionalRanges": [additional]})
        assert failed.json()["error"]["code"] == code
        assert client.get("/api/documents").json() == []
    saved = client.post(f"{PREVIEW}/commit", json={**primary, "additionalRanges": [valid]})
    assert saved.status_code == 201, saved.text
    assert [section["page"] for section in saved.json()["sections"]] == [1, 3]


def test_reviewed_ranges_share_one_text_and_range_limit(client: TestClient) -> None:
    pdf = make_pdf([["Native sentence with enough characters to skip OCR."]] * 2)
    first = {"previewId": _preview(client, pdf, 1, 1)["id"], "pages": ["x" * 1_000_001]}
    second = {"previewId": _preview(client, pdf, 2, 2)["id"], "pages": ["y" * 1_000_000]}
    failed = client.post(f"{PREVIEW}/commit", json={**first, "additionalRanges": [second]})
    assert failed.status_code == 422 and failed.json()["error"]["code"] == "text_limit"
    too_many = client.post(
        f"{PREVIEW}/commit",
        json={**first, "additionalRanges": [{**second, "pages": ["Earlier edit."]}] * 32},
    )
    assert too_many.status_code == 422
    assert client.get("/api/documents").json() == []
