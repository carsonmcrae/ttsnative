# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify Markdown import, review, and its reading and playback boundaries.

Scope: The regular upload endpoint, preview and commit with retained sources, LAN policy and
audio over the normal segment route. A deterministic voice makes pause durations measurable.
Does NOT belong: Markdown export formatting or model quality.
"""

from __future__ import annotations

import io

import numpy as np
import pytest
import soundfile as sf
from fastapi.testclient import TestClient
from httpx import Response

from lan_support import FakeListener, legacy_remote, paired, phone
from ltts.config import Settings
from ltts.container import Services
from ltts.documents import markdown_review, service

REVIEW = "/api/documents/markdown-preview"
UPLOAD = "/api/documents/upload"
SOURCE = "# Café au lait\r\n\r\nFirst line\r\nDeuxième ligne  \r\n第三行\\\r\nLast line.\r\n\r\nA new paragraph."


def _preview(
    client: TestClient, content: bytes = SOURCE.encode("utf-8-sig"), filename: str = "Test.MARKDOWN"
) -> Response:
    return client.post(REVIEW, params={"filename": filename}, content=content)


def _sections(client: TestClient, document: str) -> list[dict]:
    return client.get(f"/api/documents/{document}/sections/0").json()["segments"]


def test_regular_upload_preserves_windows_breaks_and_structure(client: TestClient) -> None:
    data = SOURCE + "\r\n\r\n- [A link](https://example.invalid)\r\n  with a continuation\r\n- `code` and **emphasis**"
    data += "\r\n\r\n> A quote\r\n> stays together\r\n\r\n```js\r\nconsole.log('example')\r\n```"
    data += "\r\n\r\n## Other chapter\r\n\r\nNew section content."
    original = data.encode("utf-8-sig")
    response = client.post(UPLOAD, params={"filename": "Note.MD"}, content=original)
    assert response.status_code == 201, response.text
    doc = response.json()
    assert doc["title"] == "Café au lait"
    assert [section["title"] for section in doc["sections"]] == ["Café au lait", "Other chapter"]
    assert [
        (item["text"], item["kind"], item["boundary"], item["paragraphIndex"]) for item in _sections(client, doc["id"])
    ] == [
        ("Café au lait", "heading", "paragraph", 0),
        ("First line", "paragraph", "line", 1),
        ("Deuxième ligne", "paragraph", "line", 1),
        ("第三行", "paragraph", "line", 1),
        ("Last line.", "paragraph", "paragraph", 1),
        ("A new paragraph.", "paragraph", "paragraph", 2),
        ("A link", "paragraph", "line", 3),
        ("with a continuation", "paragraph", "paragraph", 3),
        ("code and emphasis", "paragraph", "paragraph", 4),
        ("A quote", "paragraph", "line", 5),
        ("stays together", "paragraph", "paragraph", 5),
        ("(A code block is omitted here.)", "paragraph", "section", 6),
    ]
    download = client.get(f"/api/documents/{doc['id']}/document-export", params={"format": "source"})
    assert download.content == original


def test_multiline_heading_is_one_section_title(client: TestClient) -> None:
    data = "Long setext heading\nacross lines\n===================\n\nText below."
    doc = client.post(UPLOAD, params={"filename": "chapter.md"}, content=data.encode()).json()
    assert doc["title"] == doc["sections"][0]["title"] == "Long setext heading across lines"
    assert [(row["kind"], row["boundary"], row["text"]) for row in _sections(client, doc["id"])] == [
        ("heading", "paragraph", "Long setext heading across lines"),
        ("paragraph", "section", "Text below."),
    ]


def test_reader_edits_keep_markdown_line_boundaries_and_the_imported_source(client: TestClient) -> None:
    original = SOURCE.encode("utf-8-sig")
    created = client.post(UPLOAD, params={"filename": "draft.md"}, content=original)
    doc_id = created.json()["id"]
    document = f"/api/documents/{doc_id}"
    response = client.post(
        f"{document}/edits",
        json={
            "sectionIndex": 0,
            "paragraphIndex": 1,
            "expectedVersion": 0,
            "text": "First revised line.\nA line with [literal square brackets].\n\nA new paragraph.",
        },
    )
    assert response.status_code == 200, response.text
    assert response.json()["version"] == 1
    segments = _sections(client, doc_id)
    assert [(row["text"], row["boundary"]) for row in segments[1:4]] == [
        ("First revised line.", "line"),
        ("A line with [literal square brackets].", "paragraph"),
        ("A new paragraph.", "paragraph"),
    ]
    download = client.get(f"{document}/document-export", params={"format": "source"})
    assert download.content == original


def test_line_and_paragraph_pauses_are_present_in_the_audio(client: TestClient) -> None:
    content = b"Hold still.\nHold still.  \nHold still.\n\nHold still. Continue onward."
    result = client.post(UPLOAD, params={"filename": "pauses.md"}, content=content)
    assert result.status_code == 201, result.text
    doc_id = result.json()["id"]
    expected_silence = [0.42, 0.42, 0.62, 0.28]
    for index, period in enumerate(expected_silence):
        audio = client.get(f"/api/documents/{doc_id}/segments/{index}/audio", params={"voice": "kokoro:alpha"})
        assert audio.status_code == 200, audio.text
        samples, rate = sf.read(io.BytesIO(audio.content), dtype="float32")
        spoken_end = int(np.flatnonzero(samples)[-1])
        silence_duration = (len(samples) - 1 - spoken_end) / rate
        assert silence_duration == pytest.approx(period, abs=0.002)


def test_preview_shows_only_the_leading_indent_of_an_authored_paragraph(loopback_client: TestClient) -> None:
    draft = _preview(loopback_client, b"First line.\nSame paragraph.\n\nA new paragraph.").json()
    revision = "\u2003First line.\nSame paragraph.\n\nA new paragraph."
    updated = loopback_client.post(f"{REVIEW}/refresh", json={"previewId": draft["id"], "text": revision})
    assert updated.status_code == 200, updated.text
    assert updated.json()["blocks"] == [
        {"kind": "paragraph", "text": "\u2003First line.\nSame paragraph."},
        {"kind": "paragraph", "text": "A new paragraph."},
    ]


def test_preview_refresh_and_save_edits_keep_original_bytes(loopback_client: TestClient) -> None:
    original = SOURCE.encode("utf-8-sig")
    response = _preview(loopback_client, original)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    draft = response.json()
    assert draft["text"] == SOURCE.replace("\r\n", "\n")
    assert draft["reading"] == {
        "title": "Café au lait",
        "blocks": [
            {"kind": "heading", "text": "Café au lait"},
            {"kind": "paragraph", "text": "First line\nDeuxième ligne\n第三行\nLast line."},
            {"kind": "paragraph", "text": "A new paragraph."},
        ],
        "truncated": False,
    }
    assert loopback_client.get("/api/documents").json() == []
    body = {"previewId": draft["id"], "text": "# Revised title\n\nEdited line  \nAnother\n\nSeparate."}
    refresh = loopback_client.post(f"{REVIEW}/refresh", json=body)
    assert refresh.status_code == 200 and refresh.json()["blocks"][1]["text"] == "Edited line\nAnother"
    saved = loopback_client.post(f"{REVIEW}/commit", json=body)
    assert saved.status_code == 201, saved.text
    doc_id = saved.json()["id"]
    assert saved.json()["title"] == "Revised title"
    assert [item["boundary"] for item in _sections(loopback_client, doc_id)] == [
        "paragraph",
        "line",
        "paragraph",
        "section",
    ]
    download = loopback_client.get(f"/api/documents/{doc_id}/document-export", params={"format": "source"})
    assert download.content == original
    replay = loopback_client.post(f"{REVIEW}/commit", json=body)
    assert replay.status_code == 409 and replay.json()["error"]["code"] == "markdown_preview_expired"


def test_invalid_edits_can_retry_and_keep_the_original(loopback_client: TestClient) -> None:
    draft = _preview(loopback_client).json()
    body = {"previewId": draft["id"]}
    blank = loopback_client.post(f"{REVIEW}/commit", json={**body, "text": "  "})
    assert blank.status_code == 422 and blank.json()["error"]["code"] == "empty_document"
    assert loopback_client.get("/api/documents").json() == []
    assert loopback_client.post(f"{REVIEW}/refresh", json=body).json() == draft["reading"]
    kept = loopback_client.post(f"{REVIEW}/commit", json=body)
    assert kept.status_code == 201 and kept.json()["title"] == "Café au lait"


def test_preview_limits_and_eviction(loopback_client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(service, "_RECENT_MARKDOWN_DRAFTS", 1)
    monkeypatch.setattr(service, "MAX_MARKDOWN_DRAFT_CHARS", 300)
    non_markdown = _preview(loopback_client, b"Text only.", "note.txt")
    assert non_markdown.status_code == 415 and non_markdown.json()["error"]["code"] == "markdown_required"
    for data in (b"a" * 301, b"a" * 1_204):
        limited = _preview(loopback_client, data)
        assert limited.status_code == 422 and limited.json()["error"]["code"] == "markdown_review_limit"
    expired = _preview(loopback_client).json()["id"]
    current = _preview(loopback_client).json()["id"]
    over_limit = loopback_client.post(f"{REVIEW}/refresh", json={"previewId": current, "text": "b" * 301})
    expired_response = loopback_client.post(f"{REVIEW}/refresh", json={"previewId": expired})
    assert over_limit.status_code == 422 and over_limit.json()["error"]["code"] == "markdown_review_limit"
    assert expired_response.status_code == 409


def test_preview_sample_is_bounded_and_preserves_following_line_structure(
    loopback_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    source = b"First line\nSecond line\n\nThird line"
    monkeypatch.setattr(markdown_review, "_SAMPLE_LINES", 2)
    by_line = _preview(loopback_client, source).json()["reading"]
    assert by_line["blocks"] == [{"kind": "paragraph", "text": "First line\nSecond line"}] and by_line["truncated"]
    monkeypatch.setattr(markdown_review, "_SAMPLE_LINES", 100)
    monkeypatch.setattr(markdown_review, "_SAMPLE_CHARS", 15)
    by_chars = _preview(loopback_client, source).json()["reading"]
    assert by_chars["blocks"] == [{"kind": "paragraph", "text": "First line\nSeco"}] and by_chars["truncated"]
    exact = _preview(loopback_client, b"Fifteen letters\n\nNext").json()["reading"]
    assert exact["blocks"] == [{"kind": "paragraph", "text": "Fifteen letters"}] and exact["truncated"]


def test_legacy_network_cannot_access_markdown_drafts(settings: Settings, services: Services) -> None:
    with legacy_remote(settings, services) as remote:
        body = {"previewId": "a" * 32}
        results = [
            _preview(remote),
            remote.post(f"{REVIEW}/refresh", json=body),
            remote.post(f"{REVIEW}/commit", json=body),
        ]
        assert all(result.status_code == 403 and result.json()["error"]["code"] == "local_only" for result in results)


def test_only_regular_markdown_upload_is_available_to_paired_devices(client: TestClient, services: Services) -> None:
    services.lan.listener = FakeListener()  # type: ignore[assignment]
    assert _preview(phone(client)).status_code == 401
    device = paired(client, services)
    assert _preview(device).status_code == 403
    response = device.post(UPLOAD, params={"filename": "remote.md"}, content=b"one\ntwo")
    assert response.status_code == 201 and _sections(device, response.json()["id"])[0]["boundary"] == "line"
    assert device.post(f"/api/documents/{response.json()['id']}/markdown-preview").status_code == 403


def test_saved_markdown_uses_previous_edits_and_creates_a_revised_copy(loopback_client: TestClient) -> None:
    original_bytes = SOURCE.encode("utf-8-sig")
    imported = _preview(loopback_client, original_bytes).json()
    working = "# Working title\n\nA working line.  \nA second line."
    first = loopback_client.post(f"{REVIEW}/commit", json={"previewId": imported["id"], "text": working})
    assert first.status_code == 201, first.text
    document = f"/api/documents/{first.json()['id']}"
    bookmark = loopback_client.post(f"{document}/bookmarks", json={"segmentIndex": 1, "note": "Keep my place."})
    comment = loopback_client.post(
        f"{document}/comments", json={"sectionIndex": 0, "paragraphIndex": 1, "body": "Private note."}
    )
    assert bookmark.status_code == comment.status_code == 201
    assert loopback_client.put(f"{document}/progress", json={"segmentIndex": 1}).status_code == 204
    draft = loopback_client.post(f"{document}/markdown-preview").json()
    assert draft["text"] == working
    unchanged = loopback_client.post(f"{REVIEW}/commit", json={"previewId": draft["id"], "text": working})
    assert unchanged.status_code == 409 and unchanged.json()["error"]["code"] == "markdown_unchanged"
    revised = "# A revised title\n\nA replacement line.\nA continuation."
    saved = loopback_client.post(f"{REVIEW}/commit", json={"previewId": draft["id"], "text": revised})
    assert saved.status_code == 201, saved.text
    copy = saved.json()
    copy_path = f"/api/documents/{copy['id']}"
    assert copy["id"] != first.json()["id"] and copy["title"] == "A revised title" and copy["progress"] is None
    assert loopback_client.post(f"{copy_path}/markdown-preview").json()["text"] == revised
    assert loopback_client.post(f"{document}/markdown-preview").json()["text"] == working
    for path in (document, copy_path):
        assert loopback_client.get(f"{path}/document-export", params={"format": "source"}).content == original_bytes
    assert loopback_client.get(f"{document}/bookmarks").json()[0]["note"] == "Keep my place."
    assert loopback_client.get(f"{document}/comments").json()[0]["body"] == "Private note."
    assert loopback_client.get(document).json()["progress"]["segmentIndex"] == 1
    assert loopback_client.get(f"{copy_path}/bookmarks").json() == []
    assert loopback_client.get(f"{copy_path}/comments").json() == []


def test_old_markdown_falls_back_to_original_and_refuses_missing_large_or_wrong_sources(
    loopback_client: TestClient,
    services: Services,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client = loopback_client
    source = SOURCE.encode("utf-8-sig")
    old = client.post(UPLOAD, params={"filename": "legacy.markdown"}, content=source).json()
    plain = client.post(UPLOAD, params={"filename": "legacy.txt"}, content=b"Plain text here.").json()
    endpoint = f"/api/documents/{old['id']}/markdown-preview"
    assert client.post(endpoint).json()["text"] == SOURCE.replace("\r\n", "\n")
    wrong_type = client.post(f"/api/documents/{plain['id']}/markdown-preview")
    assert wrong_type.status_code == 415 and wrong_type.json()["error"]["code"] == "markdown_required"
    assert client.post(f"/api/documents/{'f' * 32}/markdown-preview").status_code == 404
    with monkeypatch.context() as limited:
        limited.setattr(service, "MAX_MARKDOWN_DRAFT_CHARS", 10)
        large = client.post(endpoint)
        assert large.status_code == 422 and large.json()["error"]["code"] == "markdown_review_limit"
    with services.db.connect() as conn:
        conn.execute("DELETE FROM document_sources WHERE document_id=?", (old["id"],))
    no_source = client.post(endpoint)
    assert no_source.status_code == 404 and no_source.json()["error"]["code"] == "source_missing"
