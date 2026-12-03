# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: HTTP-level tests for documents, audio, voices, jobs, preferences and system endpoints.

Scope: Uploads of every supported format through the real raw-body endpoint, validation errors and
limits, library/detail/section/progress/delete, segment audio and previews (fake engine), engine
listing/installation/updates, preferences round-trip, health/system info and cache clearing.
Does NOT belong: Middleware security tests (test_security.py) or real inference.
"""

from __future__ import annotations

import asyncio
import errno
import io
import sqlite3
import time
from collections.abc import AsyncIterator
from contextlib import closing
from pathlib import Path
from typing import Any, BinaryIO

import pytest
import soundfile as sf
from fastapi.testclient import TestClient

from builders import make_docx, make_epub, make_padded_pdf, make_pdf
from conftest import FakeEngine
from ltts import __version__, common
from ltts.app import create_app
from ltts.common import MB, save_upload_stream
from ltts.config import Settings
from ltts.container import build_services
from ltts.documents.originals import save_source
from ltts.errors import DocumentExtractionError, InsufficientStorageError


def upload(client: TestClient, name: str, data: bytes):  # type: ignore[no-untyped-def]
    return client.post("/api/documents/upload", params={"filename": name}, content=data)


def test_health(client: TestClient) -> None:
    assert client.get("/api/health").json() == {"status": "ok", "version": __version__}


def test_original_storage_explains_sqlite_single_value_limit() -> None:
    with closing(sqlite3.connect(":memory:")) as conn:
        conn.execute("CREATE TABLE document_sources (document_id, content, formatting, edited_markdown)")
        conn.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, 1024)
        with pytest.raises(DocumentExtractionError, match="library could not store") as exc:
            save_source(conn, "one-book", b"a" * 2048, "plain")
        assert exc.value.code == "original_storage_limit"
        assert conn.execute("SELECT count(*) FROM document_sources").fetchone() == (0,)


def test_original_storage_reports_full_database_without_a_partial_original(tmp_path: Path) -> None:
    with closing(sqlite3.connect(tmp_path / "library.db")) as conn:
        conn.execute("CREATE TABLE document_sources (document_id, content, formatting, edited_markdown)")
        page_count = conn.execute("PRAGMA page_count").fetchone()[0]
        page_size = conn.execute("PRAGMA page_size").fetchone()[0]
        assert conn.execute(f"PRAGMA max_page_count = {page_count}").fetchone() == (page_count,)
        with pytest.raises(InsufficientStorageError, match="disk filled while saving the original"):
            save_source(conn, "one-book", bytes(page_size * 2), "plain")
        assert conn.execute("SELECT count(*) FROM document_sources").fetchone() == (0,)


def test_original_storage_keeps_other_database_error_types() -> None:
    with closing(sqlite3.connect(":memory:")) as conn:
        conn.execute("CREATE TABLE document_sources (document_id UNIQUE, content, formatting, edited_markdown)")
        save_source(conn, "already-used", b"saved original", "plain")
        with pytest.raises(sqlite3.IntegrityError, match="UNIQUE constraint failed"):
            save_source(conn, "already-used", b"replacement", "plain")
        assert conn.execute("SELECT content FROM document_sources").fetchone() == (b"saved original",)


def test_upload_each_format_and_read_back(client: TestClient, tmp_path: Path) -> None:
    files = {
        "story.txt": b"Chapter 1\n\nOnce upon a time. The end.",
        "notes.md": b"# Notes\n\nA *short* note.",
        "paper.pdf": make_pdf([["A real PDF sentence lives here."]]),
        "letter.docx": make_docx(
            tmp_path / "l.docx", [("Heading 1", "Dear reader"), ("Normal", "Thanks for listening.")]
        ).read_bytes(),
        "book.epub": make_epub([("One", "<p>EPUB text is here.</p>")]),
    }
    for name, data in files.items():
        response = upload(client, name, data)
        assert response.status_code == 201, (name, response.text)
        detail = response.json()
        assert detail["segmentCount"] > 0 and detail["sections"], name
        section = client.get(f"/api/documents/{detail['id']}/sections/0").json()
        assert section["segments"][0]["text"], name
    assert len(client.get("/api/documents").json()) == len(files)


def test_upload_errors_are_specific(client: TestClient) -> None:
    assert upload(client, "virus.exe", b"MZ").json()["error"]["code"] == "unsupported_file_type"
    assert upload(client, "fake.pdf", b"hello").json()["error"]["code"] == "content_mismatch"
    scanned = upload(client, "scan.pdf", make_pdf([[]], image_only=True))
    assert scanned.status_code == 422 and scanned.json()["error"]["code"] == "scanned_pdf"


def with_upload_limit(settings: Settings, engines: dict[str, FakeEngine], megabytes: int) -> TestClient:
    """A client with a small warning threshold and general non-file request cap."""
    small = settings.model_copy(update={"max_upload_mb": megabytes})
    services = build_services(small, isolate_extraction=False, engine_factory=lambda _s, _m: list(engines.values()))
    return TestClient(create_app(small, services=services), headers={"X-LTTS-Client": "web"})


def test_imports_a_120_mib_900_page_pdf_as_one_document(
    settings: Settings, engines: dict[str, FakeEngine], tmp_path: Path
) -> None:
    services = build_services(settings, isolate_extraction=True, engine_factory=lambda _s, _m: list(engines.values()))
    marks = ["".join(chr(97 + index // place % 26) for place in (676, 26, 1)) for index in range(900)]
    pages = [[f"The sound of the distant morning train is marked {mark}."] for mark in marks]
    pdf = make_padded_pdf(tmp_path / "large-book.pdf", pages, 120 * MB)
    size = pdf.stat().st_size
    with TestClient(create_app(settings, services=services), headers={"X-LTTS-Client": "web"}) as client:
        with pdf.open("rb") as reader:
            response = client.post(
                "/api/documents/upload",
                params={"filename": pdf.name},
                headers={"Content-Length": str(size)},
                content=iter(lambda: reader.read(MB), b""),
            )
        assert response.status_code == 201, response.text
        document = response.json()
        assert document["pageCount"] == 900 and document["sizeBytes"] == size >= 120 * MB
        assert document["segmentCount"] == 900 and len(client.get("/api/documents").json()) == 1
    with services.db.connect() as conn:
        assert conn.execute("SELECT length(content) FROM document_sources").fetchone()[0] == size
    assert not list(settings.path("tmp").glob("*.upload"))


def test_large_document_preview_and_simple_tts_keep_processing_limits(
    loopback_client: TestClient, settings: Settings, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "max_upload_mb", 1)
    pdf = make_padded_pdf(
        tmp_path / "large.pdf", [["This first page can be read aloud."], ["A second readable page."]], 2 * MB
    )
    with pdf.open("rb") as reader:
        preview = loopback_client.post(
            "/api/documents/ocr-preview",
            params={"filename": pdf.name, "firstPage": 2},
            content=iter(lambda: reader.read(MB), b""),
        )
    assert preview.status_code == 200, preview.text
    assert preview.json()["pageCount"] == 2 and preview.json()["pages"][0]["page"] == 2
    with pdf.open("rb") as reader:
        opened = loopback_client.post(
            "/api/simple-tts/open", params={"filename": pdf.name}, content=iter(lambda: reader.read(MB), b"")
        )
    assert opened.status_code == 200 and "A second readable page." in opened.json()["text"]

    monkeypatch.setattr(settings, "max_pdf_pages", 1)
    with pdf.open("rb") as reader:
        rejected = loopback_client.post(
            "/api/documents/upload", params={"filename": pdf.name}, content=iter(lambda: reader.read(MB), b"")
        )
    assert rejected.status_code == 422 and rejected.json()["error"]["code"] == "page_limit"
    with pdf.open("rb") as reader:
        selected = loopback_client.post(
            "/api/documents/ocr-preview",
            params={"filename": pdf.name, "firstPage": 2},
            content=iter(lambda: reader.read(MB), b""),
        )
    assert selected.status_code == 200 and selected.json()["pages"][0]["page"] == 2
    assert not list(settings.path("tmp").glob("*.upload"))


def test_streamed_upload_rechecks_space_and_removes_partial_files(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen: list[tuple[int, int]] = []

    def space(_directory: Path, needed: int, reserve: int) -> None:
        seen.append((needed, reserve))
        if len(seen) == 2:
            raise InsufficientStorageError("Test disk filled between chunks.")

    async def chunks() -> AsyncIterator[bytes]:
        yield b"first"
        yield b"second"

    monkeypatch.setattr(common, "ensure_free_space", space)
    target = tmp_path / "partial.upload"
    with pytest.raises(InsufficientStorageError):
        asyncio.run(save_upload_stream(chunks(), target, reserve_mb=1))
    assert seen == [(5, 1), (6, 1)]
    assert not target.exists()

    async def canceled() -> AsyncIterator[bytes]:
        yield b"first"
        raise asyncio.CancelledError

    with pytest.raises(asyncio.CancelledError):
        asyncio.run(save_upload_stream(canceled(), target))
    assert not target.exists()


def test_streamed_upload_does_not_replace_an_existing_staging_file(tmp_path: Path) -> None:
    target = tmp_path / "another-request.upload"
    target.write_bytes(b"another request's bytes")

    async def chunks() -> AsyncIterator[bytes]:
        yield b"new upload"

    with pytest.raises(FileExistsError):
        asyncio.run(save_upload_stream(chunks(), target))
    assert target.read_bytes() == b"another request's bytes"


def test_upload_reports_actual_disk_write_failure_and_cleans_up(
    client: TestClient, settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    def write_then_fill(handle: BinaryIO, chunk: bytes, _path: Path, _reserve: int | None) -> None:
        handle.write(chunk[:6])
        raise OSError(errno.ENOSPC, "output device is full")

    monkeypatch.setattr(common, "_write_upload_chunk", write_then_fill)
    reply = upload(client, "document.txt", b"The file should never appear in the library.")
    assert reply.status_code == 507
    assert reply.json()["error"]["code"] == "insufficient_disk_space"
    assert client.get("/api/documents").json() == []
    assert not list(settings.path("tmp").glob("*.upload"))


def test_bigger_bodies_are_allowed_only_where_a_route_takes_them(
    settings: Settings, engines: dict[str, FakeEngine]
) -> None:
    with with_upload_limit(settings, engines, 1) as client:
        session_id = client.post("/api/voice-sessions").json()["id"]
        two_mb = 2 * 1024 * 1024
        # A studio recording import has its own, much larger limit: the general cap doesn't cut it off.
        recording = client.post(f"/api/voice-sessions/{session_id}/import", content=b"RIFF" + b"0" * two_mb)
        assert recording.status_code not in (413, 500), recording.text
        # Any other body over the cap is answered as too large, not as a server error.
        pasted = client.post("/api/documents/text", json={"text": "a" * two_mb})
        assert pasted.status_code == 413 and pasted.json()["error"]["code"] == "payload_too_large"


def test_paste_progress_and_delete(client: TestClient) -> None:
    doc = client.post(
        "/api/documents/text", json={"text": "First sentence. Second one. Third.", "title": "Pasted"}
    ).json()
    assert doc["title"] == "Pasted" and doc["segmentCount"] == 3
    assert (
        client.put(
            f"/api/documents/{doc['id']}/progress", json={"segmentIndex": 2, "voiceId": "kokoro:alpha"}
        ).status_code
        == 204
    )
    listed = client.get("/api/documents").json()[0]
    assert listed["progress"]["segmentIndex"] == 2 and listed["progress"]["percent"] == 100.0
    assert client.delete(f"/api/documents/{doc['id']}").status_code == 204
    assert client.get(f"/api/documents/{doc['id']}").status_code == 404


def test_invalid_ids_and_bodies_are_rejected(client: TestClient) -> None:
    assert client.get("/api/documents/not-a-hex-id").status_code == 422
    assert client.post("/api/documents/text", json={"text": ""}).status_code == 422
    assert client.put("/api/preferences", json={"unknownKey": 1}).status_code == 422


def test_segment_audio_is_cached_and_keyed_by_voice_and_pace(
    client: TestClient, engines: dict[str, FakeEngine]
) -> None:
    doc = client.post("/api/documents/text", json={"text": "Hello there. General Kenobi."}).json()
    url = f"/api/documents/{doc['id']}/segments/0/audio"
    first = client.get(url, params={"voice": "kokoro:alpha"})
    assert first.status_code == 200 and first.headers["content-type"] == "audio/wav"
    assert float(first.headers["x-audio-duration"]) > 0.2
    data, rate = sf.read(io.BytesIO(first.content))
    assert rate == 24_000 and len(data) > 0
    client.get(url, params={"voice": "kokoro:alpha"})
    assert len(engines["kokoro"].calls) == 1  # second request served from cache
    client.get(url, params={"voice": "kokoro:alpha", "pace": 1.25})
    assert len(engines["kokoro"].calls) == 2  # pace change invalidates
    assert client.get(url, params={"voice": "kokoro:missing"}).json()["error"]["code"] == "voice_not_found"
    assert (
        client.get(f"/api/documents/{doc['id']}/segments/99/audio", params={"voice": "kokoro:alpha"}).status_code == 404
    )


def test_uninstalled_engine_reports_actionable_error(client: TestClient, engines: dict[str, FakeEngine]) -> None:
    engines["kokoro"].ready = False
    doc = client.post("/api/documents/text", json={"text": "Hi."}).json()
    response = client.get(f"/api/documents/{doc['id']}/segments/0/audio", params={"voice": "kokoro:alpha"})
    assert response.status_code == 503 and response.json()["error"]["code"] == "engine_not_installed"


def test_voice_preview_and_listing(client: TestClient) -> None:
    voices = client.get("/api/voices").json()
    assert {v["id"] for v in voices} >= {"kokoro:alpha", "chatterbox:alpha"}
    preview = client.post("/api/voices/kokoro:alpha/preview", json={"text": "Short preview."})
    assert preview.status_code == 200 and preview.headers["content-type"] == "audio/wav"
    assert client.post("/api/voices/kokoro:alpha/preview", json={"text": "x" * 500}).status_code == 422


def test_engine_install_job_runs(client: TestClient, engines: dict[str, FakeEngine]) -> None:
    engines["chatterbox"].ready = False
    job = client.post("/api/engines/chatterbox/install", json={"option": "cpu"}).json()
    for _ in range(50):
        state = client.get(f"/api/jobs/{job['id']}").json()
        if state["status"] == "succeeded":
            break
        time.sleep(0.05)
    assert state["status"] == "succeeded" and state["result"] == {"option": "cpu"}
    assert next(e for e in client.get("/api/engines").json() if e["id"] == "chatterbox")["status"] == "ready"


def test_engine_update_job_runs_only_when_offered(client: TestClient, engines: dict[str, FakeEngine]) -> None:
    def chatterbox() -> dict[str, Any]:
        return next(e for e in client.get("/api/engines").json() if e["id"] == "chatterbox")

    assert chatterbox()["updateAvailable"] is False
    refused = client.post("/api/engines/chatterbox/update")
    assert refused.status_code == 409 and refused.json()["error"]["code"] == "no_update"
    engines["chatterbox"].update_available = True
    assert chatterbox()["updateAvailable"] is True
    job = client.post("/api/engines/chatterbox/update").json()
    assert job["kind"] == "install" and job["payload"]["update"] is True
    for _ in range(50):
        state = client.get(f"/api/jobs/{job['id']}").json()
        if state["status"] == "succeeded":
            break
        time.sleep(0.05)
    assert state["status"] == "succeeded" and chatterbox()["updateAvailable"] is False


def test_restoring_preferences_keeps_custom_dialogue_tags(client: TestClient) -> None:
    prefs = "/api/preferences"
    defaults = client.get(prefs).json()
    assert client.put(prefs, json={**defaults, "playbackRate": 1.5}).json()["playbackRate"] == 1.5
    assert client.put(prefs + "/dialogue", json={"tags": ["retorts softly"]}).status_code == 200
    assert client.put(prefs, json={}).json() == defaults
    assert client.get(prefs + "/dialogue").json() == {"tags": ["retorts softly"]}


@pytest.mark.parametrize(
    ("scope", "overrides"),
    [
        ("playback", {"playbackRate": 1.0, "pace": 1.0, "skipSeconds": 15, "exportFormat": "mp3"}),
        ("reading", {"autoScroll": True}),
        ("voice", {"defaultVoiceId": "kokoro:af_heart"}),
    ],
)
def test_scoped_preferences_reset_preserves_unselected_values(
    client: TestClient, scope: str, overrides: dict[str, object]
) -> None:
    original = {
        "defaultVoiceId": "kokoro:af_bella",
        "playbackRate": 1.8,
        "pace": 1.2,
        "skipSeconds": 30,
        "autoScroll": False,
        "exportFormat": "wav",
    }
    prefs_path = "/api/preferences"
    tags_path = prefs_path + "/dialogue"
    reset_path = prefs_path + "/reset"
    assert client.put(tags_path, json={"tags": ["allows softly"]}).status_code == 200
    assert client.put(prefs_path, json=original).json() == original
    assert client.post(reset_path, json={"scope": "connections"}).status_code == 422
    assert client.post(reset_path, json={"scope": scope, "unknown": True}).status_code == 422
    expected = {**original, **overrides}
    assert client.post(reset_path, json={"scope": scope}).json() == expected
    assert client.post(reset_path, json={"scope": scope}).json() == expected
    assert client.get(prefs_path).json() == expected
    assert client.get(tags_path).json()["tags"] == ["allows softly"]


def test_preferences_round_trip(client: TestClient) -> None:
    prefs = client.get("/api/preferences").json()
    assert prefs["defaultVoiceId"] == "kokoro:af_heart"
    updated = {**prefs, "playbackRate": 1.5, "exportFormat": "wav"}
    assert client.put("/api/preferences", json=updated).json()["playbackRate"] == 1.5
    assert client.get("/api/preferences").json()["exportFormat"] == "wav"


def test_system_info_and_cache_clear(client: TestClient) -> None:
    doc = client.post("/api/documents/text", json={"text": "Cache me."}).json()
    client.get(f"/api/documents/{doc['id']}/segments/0/audio", params={"voice": "kokoro:alpha"})
    info = client.get("/api/system").json()
    assert info["telemetry"] is False and info["networkExposed"] is False
    assert info["storage"]["audioCacheBytes"] > 0
    assert client.post("/api/system/cache/clear").json()["removedEntries"] == 1


def test_document_limit(settings: Settings, engines: dict[str, FakeEngine]) -> None:
    from ltts.app import create_app
    from ltts.container import build_services

    limited = settings.model_copy(update={"max_documents": 1})
    services = build_services(limited, isolate_extraction=False, engine_factory=lambda _s, _m: list(engines.values()))
    with TestClient(create_app(limited, services=services), headers={"X-LTTS-Client": "web"}) as client:
        assert client.post("/api/documents/text", json={"text": "One."}).status_code == 201
        second = client.post("/api/documents/text", json={"text": "Two."})
    assert second.status_code == 409 and second.json()["error"]["code"] == "document_limit"


def test_audio_is_playable_from_a_direct_url(client: TestClient) -> None:
    preview = client.post("/api/voices/kokoro:alpha/preview", json={"text": "Direct URL check."})
    url = preview.headers["x-audio-url"]
    assert url.startswith("/api/audio/") and len(url.rsplit("/", 1)[1]) == 64
    direct = client.get(url)
    assert direct.status_code == 200 and direct.content == preview.content
    partial = client.get(url, headers={"Range": "bytes=0-99"})
    assert partial.status_code == 206 and len(partial.content) == 100  # media elements use ranges
    assert client.get("/api/audio/" + "0" * 64).json()["error"]["code"] == "audio_not_cached"
