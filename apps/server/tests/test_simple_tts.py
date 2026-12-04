# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify Simple TTS opens short files privately using the normal document parsers.

Scope: Supported formats, paragraph boundaries, length and file errors, and the paired-device budget.
Does NOT belong: Tests for audio synthesis or persistent Library imports.
"""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from httpx import Response

from builders import make_docx, make_epub, make_pdf
from conftest import wait_job
from lan_support import FakeListener, paired, phone
from ltts.config import Settings
from ltts.container import Services
from ltts.lan.policy import WorkBudget


def _open(client: TestClient, filename: str, content: bytes) -> Response:
    return client.post("/api/simple-tts/open", params={"filename": filename}, content=content)


def test_short_uploads_return_only_editable_text(client: TestClient, settings: Settings, tmp_path: Path) -> None:
    phrase = "The bell rings at noon."
    files = {
        "story.TXT": f"Chapter 1\r\n\r\n{phrase}".encode("utf-8-sig"),
        "notes.md": f"# Notes\n\n{phrase}".encode(),
        "notes.markdown": f"# Notes\n\n{phrase}".encode(),
        "paper.pdf": make_pdf([[phrase]]),
        "letter.docx": make_docx(tmp_path / "letter.docx", [("Normal", phrase)]).read_bytes(),
        "book.epub": make_epub([("Part One", f"<p>First line.<br />Second line.</p><p>{phrase}</p>")]),
    }
    for filename, content in files.items():
        result = _open(client, filename, content)
        assert result.status_code == 200, (filename, result.text)
        assert list(result.json()) == ["text"]
        assert phrase in result.json()["text"]
        assert result.headers["cache-control"] == "no-store"
    assert _open(client, "notes.md", files["notes.md"]).json()["text"] == f"Notes\n\n{phrase}"
    assert _open(client, "book.epub", files["book.epub"]).json()["text"] == (
        f"Part One\n\nFirst line.\nSecond line.\n\n{phrase}"
    )
    assert client.get("/api/documents").json() == []
    assert list(settings.path("tmp").iterdir()) == []


@pytest.mark.parametrize(
    ("filename", "content", "status", "code"),
    [
        ("page.html", b"<p>Use the library.</p>", 415, "unsupported_file_type"),
        ("false.pdf", b"This is not a PDF.", 415, "content_mismatch"),
        ("empty.txt", b"", 415, "empty_document"),
        ("blank.txt", b"\n  \n", 422, "empty_document"),
        ("scan.pdf", make_pdf([[]], image_only=True), 422, "scanned_pdf"),
        ("long.txt", b"a" * 6_001, 422, "simple_tts_text_limit"),
        ("long-formatted.txt", b"a" * 3_000 + b"\n\n" + b"b" * 3_000, 422, "simple_tts_text_limit"),
    ],
)
def test_upload_errors_remove_temporary_files(
    client: TestClient, settings: Settings, filename: str, content: bytes, status: int, code: str
) -> None:
    result = _open(client, filename, content)
    assert result.status_code == status, result.text
    assert result.json()["error"]["code"] == code
    if code in ("simple_tts_text_limit", "unsupported_file_type"):
        assert "Library" in result.json()["error"]["message"]
    assert client.get("/api/documents").json() == []
    assert list(settings.path("tmp").iterdir()) == []


def test_accepts_the_limit_without_truncation(client: TestClient) -> None:
    passage = "a" * 6_000
    result = _open(client, "at-limit.txt", passage.encode())
    assert result.status_code == 200, result.text
    assert result.json()["text"] == passage


def test_save_audio_creates_a_downloadable_export_with_a_library_source(loopback_client: TestClient) -> None:
    client = loopback_client
    response = client.post("/api/simple-tts/export", params={"voiceId": "kokoro:alpha"}, json={"text": "A saved clip."})
    assert response.status_code == 202, response.text
    job = response.json()["id"]
    assert wait_job(client, job)["status"] == "succeeded"
    assert any(entry["job"]["id"] == job for entry in client.get("/api/exports").json())
    assert client.get(f"/api/exports/{job}/download").content.startswith(b"RIFF")
    assert client.get("/api/documents").json()[0]["title"] == "Simple TTS clip"


def test_save_audio_refuses_an_over_limit_passage_before_creating_anything(loopback_client: TestClient) -> None:
    response = loopback_client.post(
        "/api/simple-tts/export", params={"voiceId": "kokoro:alpha"}, json={"text": " " + "x" * 6001 + " "}
    )
    assert response.status_code == 422, response.text
    assert response.json()["error"]["code"] == "invalid_request"
    assert loopback_client.get("/api/documents").json() == []
    assert loopback_client.get("/api/exports").json() == []


def test_paired_extraction_uses_the_upload_budget(client: TestClient, services: Services) -> None:
    services.lan.listener = FakeListener()  # type: ignore[assignment]
    services.lan.budget = WorkBudget(1)
    stranger = _open(phone(client), "note.txt", b"On the network.")
    assert stranger.status_code == 401
    assert stranger.json()["error"]["code"] == "device_not_paired"

    device = paired(client, services)
    allowed = _open(device, "note.txt", b"After pairing.")
    assert allowed.status_code == 200, allowed.text
    assert allowed.json() == {"text": "After pairing."}
    blocked = _open(device, "note.txt", b"Over budget.")
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "lan_busy"
    assert device.post("/api/documents/text", json={"text": "Uses the same budget."}).status_code == 429
    assert client.get("/api/documents").json() == []
    assert _open(client, "note.txt", b"On the host.").status_code == 200
