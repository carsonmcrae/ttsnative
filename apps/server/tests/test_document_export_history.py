# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify the local prepared-document history.

Scope: Downloads through the app API, format labels, bounds, privacy and failures.
Does NOT belong: Audiobook history, print drivers or recovering files from disk.
"""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from ltts.container import Services
from ltts.exports.document_history import record_document_export

HISTORY = "/api/exports/document-history"
PREFERENCE = "exports/document-history"
READING = "Evening fell over the lake. A private sentence."


def test_successful_downloads_have_ordered_metadata_but_no_retained_title_or_content(
    loopback_client: TestClient, services: Services
) -> None:
    created = loopback_client.post("/api/documents/text", json={"title": "Café: 12 - Dawn", "text": READING})
    assert created.status_code == 201
    doc = created.json()["id"]
    route = f"/api/documents/{doc}/document-export"
    assert loopback_client.get(HISTORY).json() == []
    formats = {"source": "original", "txt": "txt", "md": "markdown", "html": "html", "docx": "docx"}
    for fmt in formats:
        result = loopback_client.get(route, params={"format": fmt})
        assert result.status_code == 200 and result.content
        if fmt == "source":
            assert result.content == READING.encode()
            assert result.headers["Content-Disposition"] == 'attachment; filename="original.txt"'

    response = loopback_client.get(HISTORY)
    assert response.status_code == 200 and response.headers["Cache-Control"] == "no-store"
    rows = response.json()
    assert [row["format"] for row in rows] == list(reversed(formats.values()))
    assert [row["fileName"] for row in rows] == [
        f"Café 12 - Dawn.{fmt}" for fmt in ("docx", "html", "md", "txt", "txt")
    ]
    assert {row["documentId"] for row in rows} == {doc}
    assert {row["title"] for row in rows} == {"Café: 12 - Dawn"}
    assert len({row["id"] for row in rows}) == len(formats)
    dates = [datetime.fromisoformat(row["createdAt"]) for row in rows]
    assert dates == sorted(dates, reverse=True)
    assert set(rows[0]) == {"id", "documentId", "title", "format", "fileName", "createdAt"}

    with services.db.connect() as conn:
        saved = conn.execute("SELECT value_json FROM preferences WHERE key=?", (PREFERENCE,)).fetchone()[0]
        conn.execute("UPDATE documents SET title=? WHERE id=?", ("!!!", doc))
    assert "Caf" not in saved and "private sentence" not in saved and "fileName" not in saved
    assert loopback_client.get(HISTORY).json()[0]["fileName"] == "Document.docx"
    assert loopback_client.delete(f"/api/documents/{doc}").status_code == 204
    assert loopback_client.get(HISTORY).json() == []


def test_preview_and_failed_export_do_not_record_any_download(loopback_client: TestClient, services: Services) -> None:
    doc = loopback_client.post("/api/documents/text", json={"text": READING}).json()["id"]
    route = f"/api/documents/{doc}/document-export"
    preview = loopback_client.get(route, params={"format": "html", "preview": True})
    assert preview.status_code == 200 and READING in preview.text
    assert (
        loopback_client.get(route, params={"format": "txt", "preview": True}).json()["error"]["code"]
        == "preview_format"
    )
    assert (
        loopback_client.get(route, params={"format": "txt", "version": 100}).json()["error"]["code"]
        == "version_missing"
    )
    with services.db.connect() as conn:
        conn.execute("DELETE FROM document_sources WHERE document_id=?", (doc,))
    assert loopback_client.get(route, params={"format": "source"}).json()["error"]["code"] == "source_missing"
    assert loopback_client.get(HISTORY).json() == []


def test_bookkeeping_is_bounded_and_serializes_concurrent_downloads(
    loopback_client: TestClient, services: Services
) -> None:
    doc = loopback_client.post("/api/documents/upload?filename=notes.md", content=READING.encode()).json()["id"]
    record_document_export(services.db, doc, "html")
    with ThreadPoolExecutor(max_workers=8) as pool:
        for future in [pool.submit(record_document_export, services.db, doc, "txt") for _ in range(105)]:
            future.result()
    rows = loopback_client.get(HISTORY).json()
    assert len(rows) == 100 and {row["format"] for row in rows} == {"txt"}
    assert len({row["id"] for row in rows}) == 100
    assert loopback_client.get(f"/api/documents/{doc}/document-export?format=source").status_code == 200
    newest = loopback_client.get(HISTORY).json()[0]
    assert newest["format"] == "original" and newest["fileName"] == "notes.md"


def test_a_ledger_write_failure_still_delivers_the_prepared_file(
    loopback_client: TestClient, services: Services, caplog: pytest.LogCaptureFixture
) -> None:
    doc = loopback_client.post("/api/documents/text", json={"text": READING}).json()["id"]
    with services.db.connect() as conn:
        conn.execute(
            "CREATE TRIGGER fail_download_history BEFORE INSERT ON preferences WHEN NEW.key='exports/document-history' "
            "BEGIN SELECT RAISE(ABORT,'simulated disk failure'); END"
        )
    download = loopback_client.get(f"/api/documents/{doc}/document-export?format=source")
    assert download.status_code == 200 and download.content == READING.encode()
    assert "Could not record a prepared document export (IntegrityError)." in caplog.text
    assert loopback_client.get(HISTORY).json() == []
