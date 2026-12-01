# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify failed and concurrent edits cannot change user text or move user-owned references.

Scope: Scoped undo, lost paragraphs, source-copy failures and a preset removed after indices shift.
Does NOT belong: Testing a live library, fetching models or opening external accounts.
"""

from __future__ import annotations

import io
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from ltts.container import Services
from ltts.documents import originals, revisions
from ltts.documents.edit_blocks import Location, insertion_point
from ltts.documents.edit_models import EditRequest, RestoreRequest
from ltts.documents.structures import SectionInfo, Segment
from ltts.errors import ConflictError, NotFoundError
from test_document_edits import _book, _edit


def test_preset_removal_respects_shifted_sentences_and_manual_choices(client: TestClient, services: Services) -> None:
    book = _book(client, "Lead.\n\nOld. Kept.\n\nTail.")
    doc = book.rsplit("/", 1)[1]

    def record(entries: list[list[object]]) -> None:
        with services.db.connect() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO document_presets VALUES (?,?,?,?,?)",
                (doc, "test", 1, json.dumps({"speakers": entries}), "now"),
            )

    voice = "kokoro:alpha"
    record([])
    _edit(client, book, 0, "Leading.", 0)
    record([[0, "voice", voice], [1, "speaker", "Old"], [2, "voice", voice], [3, "voice", voice]])
    with services.db.connect() as conn:
        # The owner already cleared the old speaker assignment at index 1. The other three
        # annotations still reflect the preset. A later edit must drop the obsolete locator.
        conn.executemany(
            "INSERT INTO segment_annotations VALUES (?,?,?,?)", [(doc, i, "voice", voice) for i in (0, 2, 3)]
        )
    _edit(client, book, 1, "New. Another. Kept.", 1)
    with services.db.connect() as conn:
        data = json.loads(
            conn.execute("SELECT components_json FROM document_presets WHERE document_id=?", (doc,)).fetchone()[0]
        )
        assert data["speakers"] == [[0, "voice", voice], [3, "voice", voice], [4, "voice", voice]]
        # Deliberately choose the identical voice at the preset's former index.
        conn.execute("INSERT INTO segment_annotations VALUES (?,?,?,?)", (doc, 2, "voice", voice))
    services.presets.remove(doc)
    assert [(row.index, row.voice_id) for row in services.styling.get(doc).segments] == [(2, voice)]


def test_rejected_stale_missing_empty_and_oversize_edits_leave_no_history(
    client: TestClient, services: Services
) -> None:
    book = _book(client, "Short.")
    doc = book.rsplit("/", 1)[1]
    request = {"expectedVersion": 0, "sectionIndex": 0, "paragraphIndex": 0, "text": ""}

    def code(**extra: object) -> str:
        return str(client.post(book + "/edits", json={**request, **extra}).json()["error"]["code"])

    assert code() == "empty_section"
    assert code(expectedText="Stale.") == "stale_paragraph"
    assert code(paragraphIndex=17) == "paragraph_missing"
    assert client.post(book + "/edits", json={**request, "text": "Short."}).json()["version"] == 0
    with pytest.raises(ConflictError, match="text limit"):
        revisions.apply(services.db, doc, EditRequest.model_validate({**request, "text": "Too many characters."}), 10)
    with services.db.connect() as conn:
        with pytest.raises(NotFoundError):
            insertion_point(conn, Location(doc, 0, 88))
        conn.execute(
            "INSERT INTO jobs (id,kind,status,progress,message,payload_json,created_at,updated_at) "
            "VALUES ('synthetic','export','running',0,'',?,'now','now')",
            (json.dumps({"documentId": doc}),),
        )
    assert code(text="Waiting.") == "edit_during_export"
    assert client.get(book + "/editor").json()["history"] == []
    absent = "/api/documents/" + ("a" * 32)
    for route in ("/editor", "/document-export"):
        assert client.get(absent + route).status_code == 404


def test_undo_checks_scope_action_and_overlap_and_preserves_later_prefix(client: TestClient) -> None:
    book = _book(client, "Line ends.")
    undo = book + "/edits/restore"
    assert client.post(undo, json={"expectedVersion": 0, "editId": 100}).status_code == 404
    assert (
        client.post(undo, json={"expectedVersion": 0, "editId": 1, "sectionIndex": 0}).json()["error"]["code"]
        == "restore_scope"
    )
    _edit(client, book, 0, "Line begins.")
    _edit(client, book, 1, "First line begins.")
    result = client.post(undo, json={"expectedVersion": 2, "editId": 1}).json()
    assert result["history"][0]["after"] == "First line ends."
    assert client.post(undo, json={"expectedVersion": 3, "editId": 3}).json()["error"]["code"] == "edit_action"
    _edit(client, book, 3, "Everything changed.")
    assert client.post(undo, json={"expectedVersion": 4, "editId": 1}).json()["error"]["code"] == "edit_overlap"


def test_restoring_deleted_trailing_paragraph_repairs_pause(client: TestClient) -> None:
    book = _book(client, "Alpha.\n\nBravo.")
    _edit(client, book, 0, "", 1)
    assert client.get(book + "/sections/0").json()["segments"][0]["boundary"] == "section"
    _edit(client, book, 1, "End.", 0)
    undo = book + "/edits/restore"
    assert client.post(undo, json={"expectedVersion": 2, "editId": 1}).status_code == 200
    rows = client.get(book + "/sections/0").json()["segments"]
    assert [(s["text"], s["boundary"]) for s in rows] == [("End.", "paragraph"), ("Bravo.", "section")]


def test_source_copy_failure_closes_preview_and_rolls_back_import(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, services: Services
) -> None:
    copy = tmp_path / "copy.pdf"
    copy.write_bytes(b"synthetic")
    temporary = io.BytesIO()
    monkeypatch.setattr(originals.tempfile, "TemporaryFile", lambda **_kwargs: temporary)

    def failed(*_args: object) -> None:
        raise OSError("disk full")

    monkeypatch.setattr(originals.shutil, "copyfileobj", failed)
    with pytest.raises(OSError, match="disk full"):
        originals.PreviewFile(copy)
    assert temporary.closed
    with pytest.raises(OSError, match="disk full"):
        services.document_service.ingest_text("Synthetic text.", "Synthetic title")
    assert services.document_repo.count() == 0


def test_sentence_styling_rejects_invalid_annotation_without_overwriting_speaker(
    client: TestClient, services: Services
) -> None:
    doc = _book(client).rsplit("/", 1)[1]
    services.styling.annotate(doc, 0, "speaker_override", "Alice")
    before = services.styling.get(doc)
    with pytest.raises(ValueError, match="invalid"):
        services.styling.annotate(doc, 0, "voice", "wrong voice format")
    assert services.styling.get(doc) == before
    assert services.styling.speaker_choices(doc)[0] == {"speaker_override": "Alice"}


def test_historical_export_keeps_a_deleted_paragraph_absent_after_undo(client: TestClient) -> None:
    book = _book(client, "Keep.\n\nTemporarily removed.")
    _edit(client, book, 0, "", 1)
    assert client.post(book + "/edits/restore", json={"expectedVersion": 1, "editId": 1}).status_code == 200
    url = book + "/document-export?format=txt"
    assert "Temporarily removed." not in client.get(url + "&version=1").text
    assert "Temporarily removed." in client.get(url).text


def test_atomic_restore_checks_the_result_even_when_intermediate_text_is_longer(
    client: TestClient, services: Services
) -> None:
    original = "Long introductory paragraph.\n\nEnd."
    book = _book(client, original)
    doc = book.rsplit("/", 1)[1]
    _edit(client, book, 0, "Hi.")
    _edit(client, book, 1, "A much longer ending.", 1)
    action = RestoreRequest(expected_version=2)
    with pytest.raises(ConflictError, match="text limit"):
        revisions.restore(services.db, doc, action, 8)
    assert client.get(book + "/editor").json()["version"] == 2
    revisions.restore(services.db, doc, action, len(original))
    assert [s.text for s in services.document_repo.segments_detail(doc)] == ["Long introductory paragraph.", "End."]


def test_legacy_source_unavailable_still_exports_text(client: TestClient, services: Services) -> None:
    doc = "1" * 32
    services.document_repo.insert(
        dict(
            id=doc,
            title="Older book",
            filename=None,
            file_type="paste",
            size_bytes=12,
            char_count=12,
            word_count=2,
            page_count=None,
            segment_count=1,
            warnings_json="[]",
            source_sha256="old",
        ),
        [SectionInfo(0, "Older book", 0, 1)],
        [Segment(0, 0, 0, "paragraph", "section", "Alice waits.")],
    )
    book = "/api/documents/" + doc
    assert not client.get(book + "/editor").json()["hasSource"]
    assert client.get(book + "/document-export?format=source").json()["error"]["code"] == "source_missing"
    assert "Alice waits." in client.get(book + "/document-export?format=txt&version=0").text
