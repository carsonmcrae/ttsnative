# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify local cross-library search throughout the application.

Scope: Relevance, indexing freshness, query bounds, LAN rules and a large synthetic library.
Does NOT belong: Testing user manuscripts, audio output or browser navigation.
"""

from __future__ import annotations

import asyncio
import sqlite3
from pathlib import Path
from threading import Event
from time import perf_counter
from typing import Any

import pytest
from fastapi import Request
from fastapi.testclient import TestClient
from starlette.types import Message

from conftest import FakeEngine
from lan_support import FakeListener, paired, phone
from ltts.container import Services
from ltts.db import Database
from ltts.discovery import search as discovery
from ltts.discovery.ranking import content_query, matching_offset, rank, words
from ltts.discovery.router import _watch_disconnect
from ltts.library.catalog import IncludedBooksChoice

SEARCH = "/api/discovery/search"


def _find(client: TestClient, query: str, limit: int = 5) -> list[dict[str, Any]]:
    response = client.get(SEARCH, params={"q": query, "limit": limit})
    assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
    result = response.json()
    assert not result["partial"]
    return result["hits"]


def _doc(client: TestClient, title: str, text: str) -> str:
    result = client.post("/api/documents/text", json={"title": title, "text": text})
    assert result.status_code == 201, result.text
    return str(result.json()["id"])


@pytest.mark.parametrize(
    ("query", "label", "score"),
    [
        ("Mària", "Maria", 0),
        ("alpha", "Alphabet", 1),
        ("The Bell", "Hear the bell", 2),
        ("Aplha", "Alpha", 3),
        ("Alpa", "Alpha", 3),
        ("Allpha", "Alpha", 3),
        ("Alpba", "Alpha", 3),
        ("Albbe", "Alpha", -1),
        ("alpha stark", "Stark Alpha", 2),
        ("xx", "Alpha", -1),
    ],
)
def test_rank_accepts_common_typing_errors(query: str, label: str, score: int) -> None:
    assert rank(words(query), label) == score


def test_mixed_results_group_by_type_and_point_to_the_matching_item(client: TestClient) -> None:
    first = _doc(client, "Alpha's Story", "Alpha waits by the copper door. 'I hear it,' Alpha says.")
    doc = f"/api/documents/{first}"
    assignment = client.put(f"{doc}/characters", json={"name": "Léa", "voiceId": "kokoro:alpha"})
    assert assignment.status_code == 200, assignment.text
    alias = client.put(f"{doc}/characters/aliases", json={"name": "Léa", "aliases": ["Alpha"]})
    assert alias.status_code == 200, alias.text
    preset = client.post(f"{doc}/cast-presets", json={"name": "The Alpha cast"})
    assert preset.status_code == 201, preset.text
    bookmark = client.post(f"{doc}/bookmarks", json={"segmentIndex": 1, "note": "Alpha is waiting here"})
    assert bookmark.status_code == 201, bookmark.text
    tags = client.put(f"{doc}/shelf", json={"tags": ["Alpha"]})
    assert tags.status_code == 200
    assert client.put("/api/preferences/dialogue", json={"tags": ["alpha"]}).status_code == 200
    rule = client.post("/api/pronunciations", json={"word": "Alpha", "sayAs": "AL-fuh", "documentId": first})
    assert rule.status_code == 201, rule.text

    hits = _find(client, "alpha")
    assert {(hit["kind"], hit["id"]) for hit in hits} >= {
        ("document", first),
        ("voice", "kokoro:alpha"),
        ("character", "Léa"),
        ("cast", preset.json()["id"]),
        ("bookmark", bookmark.json()["id"]),
        ("tag", "Alpha"),
        ("tag", "alpha"),
        ("pronunciation", rule.json()["id"]),
    }
    [character] = [hit for hit in hits if hit["kind"] == "character"]
    assert (character["documentId"], character["subtitle"]) == (first, "Alpha's Story · Alpha")
    assert len([hit for hit in _find(client, "Léa") if hit["kind"] == "character"]) == 1
    assert {(hit["documentId"], hit["segmentIdx"]) for hit in hits if hit["kind"] == "content"} == {
        (first, 0),
        (first, 1),
    }
    [note] = [hit for hit in hits if hit["kind"] == "bookmark"]
    assert note["documentId"] == first and note["segmentIdx"] == 1
    assert "waiting here" in note["subtitle"]
    assert client.put(f"{doc}/cast/review/1", json={"speaker": "Merrin"}).status_code == 204
    [reviewed] = [hit for hit in _find(client, "merrin") if hit["kind"] == "character"]
    assert (reviewed["id"], reviewed["documentId"], reviewed["segmentIdx"]) == ("Merrin", first, 1)
    edited = client.patch(f"{doc}/bookmarks/{note['id']}", json={"note": "padding " * 100 + "nightfalcon"})
    assert edited.status_code == 200
    [matched] = [hit for hit in _find(client, "nightfalcon") if hit["kind"] == "bookmark"]
    assert matched["subtitle"].startswith("…") and "nightfalcon" in matched["subtitle"]
    assert not any(hit["kind"] == "bookmark" for hit in _find(client, "waiting here"))


def test_edits_and_deletes_take_effect_in_the_same_sqlite_transaction(client: TestClient, services: Services) -> None:
    first = _doc(client, "New novel", "Jasper put the jasperstone on the desk.")
    assert [hit["segmentIdx"] for hit in _find(client, "jasperstone") if hit["kind"] == "content"] == [0]
    with services.db.connect() as conn:
        conn.execute("UPDATE documents SET title = 'Old novel' WHERE id = ?", (first,))
        conn.execute("UPDATE segments SET text = 'Rose quartz on the desk.' WHERE document_id = ?", (first,))
    assert all(hit["kind"] != "content" for hit in _find(client, "jasperstone"))
    assert [hit["title"] for hit in _find(client, "rose quartz") if hit["kind"] == "content"] == ["Old novel"]
    # A SQLite compaction can change the implicit rowid of segments. Search uses stable explicit IDs.
    with services.db.connect() as conn:
        conn.execute("VACUUM")
    assert [hit["documentId"] for hit in _find(client, "quartz") if hit["kind"] == "content"] == [first]
    assert client.delete(f"/api/documents/{first}").status_code == 204
    assert _find(client, "rose quartz") == []
    second = _doc(client, "A long passage", "It was " + ("so " * 75) + "very dark in the Straße, déja vu.")
    [passage] = [hit for hit in _find(client, "Straße") if hit["kind"] == "content"]
    assert passage["documentId"] == second and "Straße" in passage["subtitle"]
    assert len([hit for hit in _find(client, "deja vu") if hit["kind"] == "content"]) == 1
    assert client.delete(f"/api/documents/{second}").status_code == 204
    with services.db.connect() as conn:
        assert conn.execute("SELECT COUNT(*) FROM discovery_segment_refs").fetchone()[0] == 0


def test_included_books_and_downloadable_voices_use_current_availability(
    client: TestClient, services: Services, engines: dict[str, FakeEngine]
) -> None:
    engines["kokoro"].ready = False
    [alpha, *_] = [hit for hit in _find(client, "alpha") if hit["kind"] == "voice" and hit["id"] == "kokoro:alpha"]
    assert alpha["subtitle"].endswith("Download required")
    assert "a-christmas-carol" in {hit["id"] for hit in _find(client, "christmas carol") if hit["kind"] == "work"}
    assert client.put("/api/library/works/a-christmas-carol/hidden", json={"hidden": True}).status_code == 200
    assert all(hit["kind"] != "work" for hit in _find(client, "christmas carol"))
    loaded = client.post("/api/library/works/a-christmas-carol/open", json={})
    assert loaded.status_code == 201, loaded.text
    assert client.put("/api/library/works/a-christmas-carol/hidden", json={"hidden": False}).status_code == 200
    assert all(hit["kind"] != "work" for hit in _find(client, "christmas carol"))
    services.catalog.set_enabled(IncludedBooksChoice(enabled=False))
    assert all(hit["kind"] != "work" for hit in _find(client, "Treasure Island"))


def test_bounds_escaping_and_paired_network_access(client: TestClient, services: Services) -> None:
    services.lan.listener = FakeListener()  # type: ignore[assignment]
    assert _find(client, "") == []
    assert _find(client, '"*%_\\"') == []
    assert content_query("ab c") is None
    assert len([hit for hit in _find(client, "Al", 1) if hit["kind"] == "voice"]) == 1
    assert matching_offset("There is no matching word in this excerpt.", ("unlisted",)) == 0
    assert content_query('alpha "OR" other*') == '"alpha" AND "OR" AND "other"*'
    assert client.get(SEARCH, params={"q": "x" * 121}).status_code == 422
    assert client.get(SEARCH, params={"q": "alpha", "limit": 11}).status_code == 422
    assert len([hit for hit in _find(client, "Alpha", 1) if hit["kind"] == "voice"]) == 1
    assert phone(client).get(SEARCH, params={"q": "Alpha"}).status_code == 401
    assert any(hit["kind"] == "voice" for hit in _find(paired(client, services), "alpha"))


def test_aged_query_and_preceding_disconnection_stop_the_work(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    event = Event()
    event.set()
    assert discovery.search(services, "alpha", 5, event).hits == []
    _doc(client, "Library novel", "The library has two floors.")
    monkeypatch.setattr(discovery, "MAX_SECONDS", 0)
    assert discovery.search(services, "rare word", 5, Event()).partial


def test_query_interrupt_is_partial_but_other_database_errors_propagate(
    services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        discovery,
        "_CONTENT",
        "WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n WHERE x < 2000) SELECT sum(x), ?, ? FROM n",
    )
    monkeypatch.setattr(discovery, "MAX_SECONDS", 0)
    assert discovery.search(services, "needle", 1, Event()).partial
    monkeypatch.setattr(discovery, "_CONTENT", "SELECT ?, ? FROM missing_search_table")
    with pytest.raises(sqlite3.OperationalError, match="no such table"):
        discovery.search(services, "needle", 1, Event())


def test_disconnect_marks_current_search_for_cancellation() -> None:
    received = iter(({"type": "http.request"}, {"type": "http.disconnect"}))

    async def receive() -> Message:
        return next(received)

    event = Event()
    asyncio.run(_watch_disconnect(Request({"type": "http"}, receive), event))
    assert event.is_set()


def test_one_hundred_thousand_sentence_library_stays_responsive(
    services: Services, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # A migrated isolated SQLite file with 500 books with 200 sentences each. No fixture audio or user data.
    database = Database(tmp_path / "large.sqlite3")
    database.migrate()
    monkeypatch.setattr(services, "db", database)
    with database.connect() as conn:
        for book in range(500):
            identifier = f"{book:032x}"
            conn.execute(
                """INSERT INTO documents VALUES (?, ?, NULL, 'txt', 10000, 10000, 2000,
                     NULL, 200, '[]', '[]', ?, '2026-11-30', NULL)""",
                (identifier, f"Library volume {book}", identifier * 2),
            )
            conn.executemany(
                """INSERT INTO segments (document_id,idx,section_idx,paragraph_idx,kind,boundary,text)
                   VALUES (?, ?, 0, 0, 'paragraph', 'sentence', ?)""",
                [(identifier, index, f"This is a common chapter. The sequence is {index}.") for index in range(200)],
            )
        conn.execute(
            "UPDATE segments SET text = 'The jasperstone is here.' WHERE document_id = ? AND idx = 199", (identifier,)
        )
    candidates = (("jasperstone", 1), ("common chapter", 10))
    for query, count in candidates:
        started = perf_counter()
        result = discovery.search(services, query, 10, Event())
        wall = perf_counter() - started
        assert not result.partial and len([hit for hit in result.hits if hit.kind == "content"]) == count
        assert wall < 0.6
        print(f"{query!r}, 500 documents and 100,000 sentences: {wall * 1000:.1f} ms")


def test_search_keeps_imported_media_and_opted_in_comments_on_the_host(client: TestClient, services: Services) -> None:
    doc = _doc(client, "Lantern Gate", "This private manuscript has two short sentences.")
    saved = client.post(
        f"/api/documents/{doc}/comments",
        json={"body": "fixture coral observatory", "sectionIndex": 0, "searchable": True},
    )
    assert saved.status_code == 201, saved.text
    with services.db.connect() as db:
        db.execute(
            "INSERT INTO imported_media (id, kind, name, tags_json, digest, size_bytes, duration_seconds) "
            "VALUES (?, 'music', 'Fixture Audio', '[\"coral observatory\"]', ?, 50, 1)",
            ("m" * 32, "a" * 64),
        )
    assert {hit["kind"] for hit in _find(client, "coral observatory")} == {"comment", "media"}
    services.lan.listener = FakeListener()  # type: ignore[assignment]
    assert _find(paired(client, services), "coral observatory") == []
