# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Protect PDF margin cleanup and the reader's existing per-selection controls.

Scope: Positioned PDF import, exact matching, narration and export parity, and portable recovery.
Does NOT belong: Statistical detection of repeated margin labels.
"""

from pathlib import Path

from fastapi.testclient import TestClient

from builders import make_pdf
from conftest import FakeEngine
from ltts.container import Services
from ltts.db import Database
from ltts.documents.cleanup_store import CleanupStore
from ltts.documents.page_cleanup import PageCleanupStore
from ltts.recovery_portable import DATABASE
from test_document_cleanup_api import FURNITURE, cleanup, exported, harbour, paste, skips
from test_ignored_text import _put, _target

PHRASE = "The Lightkeeper."
BODY = [
    "The night watch started at the harbour and lasted until the other sailors came back.",
    "We walked behind the farm and saw a candle in the window across the garden.",
    "The bells rang until the tide began to turn and the little ships drifted into port.",
    "A heavy storm covered most of the island but passed outside the harbour wall.",
    "A lamp burned all along the stair until the keeper came down after midnight.",
    "The tower held a lamp for ships and sailors saw it gleaming beyond the bay.",
    PHRASE,
    "They spent a long afternoon repairing the boat and packed their things after dark.",
]


def test_exact_positioned_phrase_preserves_body_and_survives_portable_recovery(
    client: TestClient, engines: dict[str, FakeEngine]
) -> None:
    response = client.post(
        "/api/documents/upload",
        params={"filename": "lightkeeper.pdf"},
        content=make_pdf([BODY], footers=[PHRASE]),
    )
    assert response.status_code == 201, response.text
    doc = response.json()["id"]
    book = f"/api/documents/{doc}"
    path = book + "/page-cleanup"
    before = client.get(book + "/sections/0").json()["segments"]
    exact = [segment["index"] for segment in before if segment["text"] == PHRASE]
    assert len(exact) == 2, before
    assert client.get(path).json() == {
        "available": True,
        "enabled": True,
        "phrases": [],
        "canMatchPhrases": True,
        "detectedCount": 0,
        "matchedCount": 0,
    }
    no_match = client.put(path, json={"enabled": True, "phrases": ["Lightkeeper"]})
    assert no_match.json()["matchedCount"] == 0 and skips(client, doc) == {}
    enabled = client.put(path, json={"enabled": True, "phrases": ["  THE Lightkeeper. ", "the lightkeeper."]})
    assert enabled.status_code == 200, enabled.text
    assert enabled.json()["phrases"] == ["THE Lightkeeper."] and enabled.json()["matchedCount"] == 1
    assert skips(client, doc) == {exact[1]: "footer"}
    assert client.get(book + "/sections/0").json()["segments"] == before
    audio = client.get(f"{book}/segments/{exact[0]}/audio", params={"voice": "kokoro:alpha"})
    assert audio.status_code == 200
    assert engines["kokoro"].calls[-1][0] == PHRASE
    count, spoken = exported(client, engines["kokoro"], doc)
    assert count == len(before) - 1 and PHRASE not in spoken  # body already cached; footer was skipped
    archive = client.post("/api/recovery/archives", json={"scope": "complete"})
    assert archive.status_code == 201, archive.text
    restored = client.post(f"/api/recovery/archives/{archive.json()['id']}/restore-copy")
    assert restored.status_code == 201, restored.text
    saved = PageCleanupStore(Database(Path(restored.json()["directory"]) / DATABASE))
    assert saved.get(doc).model_dump(by_alias=True) == enabled.json()
    assert cleanup(client, doc, "undo")["items"] == [] and skips(client, doc) == {}
    assert client.get(path).json()["enabled"] is False
    cleanup(client, doc, "apply")
    assert skips(client, doc) == {exact[1]: "footer"}
    assert _put(client, book, _target(exact[1], PHRASE, 0, len(PHRASE))).status_code == 200
    assert client.put(path, json={"enabled": False, "phrases": [PHRASE]}).status_code == 200
    assert skips(client, doc) == {exact[1]: "manual"}


def test_legacy_settings_cannot_match_body_or_remove_manual_skips(client: TestClient, services: Services) -> None:
    doc = harbour(client)["id"]
    path = f"/api/documents/{doc}/page-cleanup"
    assert client.get(path).json() == {
        "available": True,
        "enabled": True,
        "phrases": [],
        "canMatchPhrases": False,
        "detectedCount": 8,
        "matchedCount": 0,
    }
    assert client.put(path, json={"enabled": True, "phrases": ["THE SILENT HARBOUR"]}).status_code == 409
    book = f"/api/documents/{doc}"
    header = "THE SILENT HARBOUR"
    assert _put(client, book, _target(0, header, 0, len(header))).status_code == 200
    assert client.put(path, json={"enabled": False, "phrases": []}).json()["enabled"] is False
    assert skips(client, doc) == {0: "manual"}
    assert client.put(path, json={"enabled": True, "phrases": []}).json()["enabled"] is True
    assert skips(client, doc) == FURNITURE | {0: "manual"}
    assert client.put(path, json={"enabled": True, "phrases": ["multiple\nlines"]}).status_code == 422
    assert client.delete(book).status_code == 204
    # A concurrent deletion between route validation and undo cannot recreate the preference.
    assert CleanupStore(services.db).undo(doc).items == []
    with services.db.connect() as conn:
        assert not conn.execute("SELECT key FROM preferences WHERE key LIKE 'pdf-page-cleanup/%'").fetchall()
    assert client.get(path).status_code == 404


def test_phrase_matching_refuses_a_partly_marked_pdf_paragraph(client: TestClient, services: Services) -> None:
    response = client.post(
        "/api/documents/upload",
        params={"filename": "lightkeeper.pdf"},
        content=make_pdf([BODY], footers=[PHRASE]),
    )
    assert response.status_code == 201, response.text
    doc = response.json()["id"]
    with services.db.connect() as conn:
        # Simulate a restored layout with one paragraph containing both body and measured footer text.
        edge = conn.execute(
            "SELECT segment_idx FROM segment_annotations WHERE document_id=? AND kind='pdf_page_edge' AND value='footer'",
            (doc,),
        ).fetchone()[0]
        conn.execute("UPDATE segments SET paragraph_idx=0 WHERE document_id=? AND idx=?", (doc, edge))
    path = f"/api/documents/{doc}/page-cleanup"
    update = client.put(path, json={"enabled": True, "phrases": [PHRASE]})
    assert update.status_code == 200 and update.json()["matchedCount"] == 0
    assert skips(client, doc) == {}


def test_documents_without_page_details_keep_manual_ignore(client: TestClient) -> None:
    doc = paste(client, PHRASE)
    book = f"/api/documents/{doc}"
    path = book + "/page-cleanup"
    assert client.get(path).json() == {
        "available": False,
        "enabled": False,
        "phrases": [],
        "canMatchPhrases": False,
        "detectedCount": 0,
        "matchedCount": 0,
    }
    update = client.put(path, json={"enabled": True, "phrases": []})
    assert update.status_code == 409 and "no identified page details" in update.text
    assert _put(client, book, _target(0, PHRASE, 0, len(PHRASE))).status_code == 200
    assert skips(client, doc) == {0: "manual"}
