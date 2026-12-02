# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Exercise both Markdown workflows with an original poem and heading export cases.

Scope: Upload, preview, reading boundaries, revised copies, and document downloads.
Does NOT belong: Browser layout or audio synthesis measurements.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from ltts.config import REPO_ROOT

UPLOAD = "/api/documents/upload"
REVIEW = "/api/documents/markdown-preview"
POEM = REPO_ROOT / "tests" / "fixtures" / "documents" / "tideglass-verse.md"


def _read_segments(client: TestClient, document: str, section: int) -> list[tuple[str, str, int]]:
    response = client.get(f"{document}/sections/{section}")
    assert response.status_code == 200, response.text
    return [(row["text"], row["boundary"], row["paragraphIndex"]) for row in response.json()["segments"]]


def _save_preview(client: TestClient, preview: dict, text: str) -> str:
    response = client.post(f"{REVIEW}/commit", json={"previewId": preview["id"], "text": text})
    assert response.status_code == 201, response.text
    return f"/api/documents/{response.json()['id']}"


def test_uploaded_and_reviewed_poem_keep_the_same_reading_structure(loopback_client: TestClient) -> None:
    client = loopback_client
    source = POEM.read_bytes()
    uploaded = client.post(UPLOAD, params={"filename": POEM.name}, content=source)
    assert uploaded.status_code == 201, uploaded.text
    regular = f"/api/documents/{uploaded.json()['id']}"
    response = client.post(REVIEW, params={"filename": POEM.name}, content=source)
    assert response.status_code == 200, response.text
    preview = response.json()
    assert preview["reading"]["blocks"] == [
        {"kind": "heading", "text": "The Tideglass at Harbor Gate"},
        {
            "kind": "paragraph",
            "text": "A bell rang. The gulls rose.\nBlue light crossed the water\n"
            "A lamplighter counted three\nThe quiet carried it home.",
        },
        {
            "kind": "paragraph",
            "text": "Salt slept against the window.\nThe glass held one last star.\nNo hand could turn the tide.",
        },
        {"kind": "paragraph", "text": "14 Juniper Way\nNorth Pier District\nHaven, MA 01952"},
        {"kind": "paragraph", "text": "“Keep the lens dry,” said Mara."},
        {"kind": "heading", "text": "Field notes from the lower quay"},
        {"kind": "paragraph", "text": "The clock stopped at dawn.\nIts shadow stretched to the steps."},
        {"kind": "paragraph", "text": "The tide left three small shells."},
        {"kind": "paragraph", "text": "Here the channel narrows.\nEven a whisper reaches the other bank."},
        {"kind": "paragraph", "text": "The distant marker glowed\nuntil a steamer blocked the light."},
        {"kind": "paragraph", "text": "The keeper closed the ledger."},
    ]
    reviewed = _save_preview(client, preview, preview["text"])

    first_section = [
        ("The Tideglass at Harbor Gate", "paragraph", 0),
        ("A bell rang.", "sentence", 1),
        ("The gulls rose.", "line", 1),
        ("Blue light crossed the water", "line", 1),
        ("A lamplighter counted three", "line", 1),
        ("The quiet carried it home.", "paragraph", 1),
        ("Salt slept against the window.", "line", 2),
        ("The glass held one last star.", "line", 2),
        ("No hand could turn the tide.", "paragraph", 2),
        ("14 Juniper Way", "line", 3),
        ("North Pier District", "line", 3),
        ("Haven, MA 01952", "paragraph", 3),
        ("“Keep the lens dry,” said Mara.", "section", 4),
    ]
    second_section = [
        ("Field notes from the lower quay", "paragraph", 5),
        ("The clock stopped at dawn.", "line", 6),
        ("Its shadow stretched to the steps.", "paragraph", 6),
        ("The tide left three small shells.", "paragraph", 7),
        ("Here the channel narrows.", "line", 8),
        ("Even a whisper reaches the other bank.", "paragraph", 8),
        ("The distant marker glowed", "line", 9),
        ("until a steamer blocked the light.", "paragraph", 9),
        ("The keeper closed the ledger.", "section", 10),
    ]
    for document in (regular, reviewed):
        assert _read_segments(client, document, 0) == first_section
        assert _read_segments(client, document, 1) == second_section
        assert client.get(f"{document}/document-export?format=source").content == source


def test_revising_reviewed_poem_keeps_cast_notes_progress_and_original_bytes(loopback_client: TestClient) -> None:
    client = loopback_client
    source = POEM.read_bytes()
    preview = client.post(REVIEW, params={"filename": POEM.name}, content=source).json()
    working = preview["text"].replace("Salt slept", "Sea salt slept")
    refreshed = client.post(f"{REVIEW}/refresh", json={"previewId": preview["id"], "text": working})
    assert refreshed.status_code == 200, refreshed.text
    assert refreshed.json()["blocks"][2]["text"].startswith("Sea salt slept")
    document = _save_preview(client, preview, working)
    assert _read_segments(client, document, 0)[6] == ("Sea salt slept against the window.", "line", 2)
    reader_edition = "Sea salt warmed against the window.\nThe glass held one last star.\nNo hand could turn the tide."
    edited = client.post(
        f"{document}/edits",
        json={"sectionIndex": 0, "paragraphIndex": 2, "expectedVersion": 0, "text": reader_edition},
    )
    assert edited.status_code == 200, edited.text
    assert _read_segments(client, document, 0)[6] == ("Sea salt warmed against the window.", "line", 2)
    downloaded = client.get(f"{document}/document-export?format=md")
    assert downloaded.status_code == 200, downloaded.text
    read_back = client.post(UPLOAD, params={"filename": "reading-edition.md"}, content=downloaded.content)
    assert read_back.status_code == 201, read_back.text
    exported_document = f"/api/documents/{read_back.json()['id']}"
    assert _read_segments(client, exported_document, 0) == _read_segments(client, document, 0)
    assert _read_segments(client, exported_document, 1) == _read_segments(client, document, 1)
    assert client.post(f"{document}/bookmarks", json={"segmentIndex": 2, "note": "Pause here."}).status_code == 201
    assert (
        client.post(
            f"{document}/comments", json={"sectionIndex": 0, "paragraphIndex": 1, "body": "Read at dusk."}
        ).status_code
        == 201
    )
    assert client.put(f"{document}/progress", json={"segmentIndex": 2}).status_code == 204
    assigned = client.put(f"{document}/characters", json={"name": "Mara", "voiceId": "kokoro:alpha"})
    assert assigned.status_code == 200, assigned.text

    reopened = client.post(f"{document}/markdown-preview").json()
    assert reopened["text"] == working
    revised = working.replace("The distant marker glowed", "The distant marker flickered")
    copy = _save_preview(client, reopened, revised)
    assert copy != document
    assert _read_segments(client, document, 0)[6][0] == "Sea salt warmed against the window."
    assert _read_segments(client, copy, 1)[6] == ("The distant marker flickered", "line", 9)
    assert _read_segments(client, document, 1)[6] == ("The distant marker glowed", "line", 9)
    assert client.post(f"{copy}/markdown-preview").json()["text"] == revised
    assert client.post(f"{document}/markdown-preview").json()["text"] == working
    assert client.get(f"{document}/bookmarks").json()[0]["note"] == "Pause here."
    assert client.get(f"{document}/comments").json()[0]["body"] == "Read at dusk."
    assert client.get(document).json()["progress"]["segmentIndex"] == 2
    assert {row["name"]: row["voiceId"] for row in client.get(f"{document}/characters").json()}[
        "Mara"
    ] == "kokoro:alpha"
    for path in (document, copy):
        assert client.get(f"{path}/document-export?format=source").content == source


@pytest.mark.parametrize("hard_break", ["  ", "\\"])
def test_explicit_heading_break_survives_preview_and_reading_markdown_export(
    loopback_client: TestClient, hard_break: str
) -> None:
    client = loopback_client
    source = f"The Long\nRoad{hard_break}\nHome\n=====\n\nFirst line\n\\===\nSecond line.\n".encode()
    response = client.post(REVIEW, params={"filename": "chapter.md"}, content=source)
    assert response.status_code == 200, response.text
    preview = response.json()
    assert preview["reading"]["title"] == "The Long Road Home"
    assert preview["reading"]["blocks"][0] == {"kind": "heading", "text": "The Long Road\nHome"}
    document = _save_preview(client, preview, preview["text"])
    expected = [
        ("The Long Road", "line", 0),
        ("Home", "paragraph", 0),
        ("First line", "line", 1),
        ("===", "line", 1),
        ("Second line.", "section", 1),
    ]
    assert _read_segments(client, document, 0) == expected
    edited_title = "The Short Way\nBack"
    edited = client.post(
        f"{document}/edits", json={"sectionIndex": 0, "paragraphIndex": 0, "expectedVersion": 0, "text": edited_title}
    )
    assert edited.status_code == 200, edited.text
    assert client.get(document).json()["sections"][0]["title"] == "The Short Way Back"
    revised = [("The Short Way", "line", 0), ("Back", "paragraph", 0), *expected[2:]]
    assert _read_segments(client, document, 0) == revised
    for version, title, segments in ((0, "The Long Road Home", expected), (1, "The Short Way Back", revised)):
        downloaded = client.get(f"{document}/document-export", params={"format": "md", "version": version})
        assert downloaded.status_code == 200, downloaded.text
        exported = client.post(UPLOAD, params={"filename": "chapter-export.md"}, content=downloaded.content)
        assert exported.status_code == 201, exported.text
        assert [section["title"] for section in exported.json()["sections"]] == [title]
        assert _read_segments(client, f"/api/documents/{exported.json()['id']}", 0) == segments
