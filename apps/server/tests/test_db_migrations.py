# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Tests for the migration registry and for upgrading databases people already have.
Scope: The registry has exactly the agreed entries (1–13 from main, 14–16 from the literary library, 17
from sound effects; see docs/architecture/literary-library.md section 2) and each of 14–17 creates the
tables it owns and no others. A database left at version 1 (v2.0.0), 5 (the first desktop build), 13
(the voices and LAN release) or 16 (the literary library) upgrades to the current version with every document, segment, reading position,
bookmark, pronunciation, voice profile and preference unchanged, the app then lists those documents with
default shelf facets, and migrating again changes nothing. A fresh database reaches the same version
with a sound schema.
Does NOT belong: What the new tables mean (test_library_organization.py, test_library_catalog.py).
"""

from __future__ import annotations

import json
import re
import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from conftest import FakeEngine
from ltts.app import create_app
from ltts.config import Settings
from ltts.container import build_services
from ltts.db import MIGRATIONS, Database

CURRENT = 28
OWNED = {
    14: {"folders", "document_shelf", "document_genres", "document_tags", "collections", "collection_documents"},
    15: {"bundled_documents", "hidden_works"},
    16: {"document_presets"},
    17: {"sound_effects", "sound_analyses"},
    19: {"character_aliases"},
    20: {"discovery_segment_refs"},
    21: {"document_sources", "paragraph_edits", "paragraph_origins", "document_comments"},
    22: {"imported_media", "media_assignments"},
    23: {"manuscripts"},
    25: {"manuscript_revisions", "manuscript_chapter_bodies", "manuscript_revision_chapters"},
    26: {"document_narration_rules"},
    27: {"paragraph_indents"},
}
ADDED = set().union(*OWNED.values())
DOC = "d" * 32
NOW = "2026-10-01T00:00:00+00:00"


def tables_created(script: str) -> set[str]:
    return set(re.findall(r"CREATE TABLE (?:IF NOT EXISTS )?(\w+)", script))


def test_the_registry_has_the_agreed_entries() -> None:
    assert len(MIGRATIONS) == CURRENT
    for number, tables in OWNED.items():
        assert tables_created(MIGRATIONS[number - 1]) == tables
        earlier = {table for script in MIGRATIONS[: number - 1] for table in tables_created(script)}
        assert not tables & earlier
    assert all("IF NOT EXISTS" in MIGRATIONS[number - 1] for number in OWNED)


def _at_version(path: Path, version: int) -> None:
    """A database as a build with ``version`` migrations left it, with the rows a person would have."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(path) as conn:
        for number, script in enumerate(MIGRATIONS[:version], start=1):
            conn.executescript(f"BEGIN; {script}; PRAGMA user_version = {number}; COMMIT;")
        conn.execute(
            "INSERT INTO documents (id, title, filename, file_type, size_bytes, char_count, word_count, page_count, "
            "segment_count, sections_json, warnings_json, source_sha256, created_at, last_opened_at) "
            "VALUES (?, 'Old Book', 'old.txt', 'txt', 20, 20, 4, NULL, 2, ?, '[]', ?, ?, NULL)",
            (
                DOC,
                json.dumps([{"index": 0, "title": "Old Book", "start_segment": 0, "segment_count": 2}]),
                "0" * 64,
                NOW,
            ),
        )
        conn.executemany(
            "INSERT INTO segments (document_id, idx, section_idx, paragraph_idx, kind, boundary, text) "
            "VALUES (?, ?, 0, 0, 'paragraph', 'sentence', ?)",
            [(DOC, 0, "First sentence."), (DOC, 1, "Second one.")],
        )
        conn.execute(
            "INSERT INTO progress (document_id, segment_idx, voice_id, updated_at) VALUES (?, 1, 'kokoro:alpha', ?)",
            (DOC, NOW),
        )
        conn.execute("INSERT INTO preferences (key, value_json) VALUES ('playback_rate', '1.25')")
        conn.execute(
            "INSERT INTO voice_profiles (id, name, engine_id, duration_s, sample_rate, quality_json, consent_statement, "
            "consented_at, source, created_at) VALUES (?, 'Mine', 'chatterbox', 12.0, 24000, '{}', 'I consent', ?, "
            "'recording', ?)",
            ("c" * 32, NOW, NOW),
        )
        if version >= 5:
            conn.execute(
                "INSERT INTO bookmarks (id, document_id, segment_idx, note, created_at) VALUES (?, ?, 1, 'note', ?)",
                ("b" * 32, DOC, NOW),
            )
            conn.execute(
                "INSERT INTO pronunciations (id, word, say_as, match_case, created_at) VALUES (?, 'Kael', 'Kale', 0, ?)",
                ("e" * 32, NOW),
            )
        if version >= 7:
            conn.execute("INSERT INTO document_details (document_id, author) VALUES (?, 'Saved author')", (DOC,))
        if version >= 8:
            conn.execute(
                "INSERT INTO document_characters (document_id, name, voice_id) VALUES (?, 'Ann', 'kokoro:alpha')",
                (DOC,),
            )
        conn.commit()


def _rows(path: Path) -> dict[str, list[tuple[object, ...]]]:
    with sqlite3.connect(path) as conn:
        tables = [
            r[0]
            for r in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
        ]
        rows = {}
        for table in sorted(tables):  # names come from sqlite_master, not from input
            rows[table] = conn.execute(f"SELECT * FROM {table} ORDER BY 1").fetchall()  # noqa: S608
        return rows


@pytest.mark.parametrize("version", [1, 5, 13, 16, 19, 20, 25, 27])
def test_a_database_people_already_have_upgrades_with_its_rows_intact(
    version: int, settings: Settings, engines: dict[str, FakeEngine]
) -> None:
    settings.path()
    _at_version(settings.database_path, version)
    before = _rows(settings.database_path)
    assert sqlite3.connect(settings.database_path).execute("PRAGMA user_version").fetchone()[0] == version

    Database(settings.database_path).migrate()
    after = _rows(settings.database_path)
    with sqlite3.connect(settings.database_path) as conn:
        assert conn.execute("PRAGMA user_version").fetchone()[0] == CURRENT
        assert conn.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
    for table, rows in before.items():
        # Every row is still there with every value it had; later migrations only append columns with defaults.
        assert [row[: len(rows[0])] if rows else row for row in after[table]] == rows, table
    assert [row[1:] for row in after["discovery_segment_refs"]] == [(DOC, 0), (DOC, 1)]
    assert [row[-1] for row in after["segments"]] == ["[]", "[]"]
    for table in ADDED - {"discovery_segment_refs"}:
        assert after[table] == []  # nothing is organised or bundled on a person's behalf

    # The app opens the upgraded database and shows the same document with default facets.
    services = build_services(settings, isolate_extraction=False, engine_factory=lambda _s, _m: list(engines.values()))
    with TestClient(create_app(settings, services=services), headers={"X-LTTS-Client": "web"}) as client:
        [doc] = client.get("/api/documents").json()
        assert doc["id"] == DOC and doc["title"] == "Old Book" and doc["progress"]["segmentIndex"] == 1
        assert doc["shelf"] == {
            "folderId": None, "favorite": False, "documentType": None, "genres": [], "tags": [], "collectionIds": [],
        }  # fmt: skip
        assert doc["bundledWorkId"] is None
        assert doc["author"] == ("Saved author" if version >= 7 else None)
        assert doc["language"] is None
        assert client.get("/api/library/folders").json() == [] and client.get("/api/library/works").status_code == 200
        if version >= 5:
            assert [b["note"] for b in client.get(f"/api/documents/{DOC}/bookmarks").json()] == ["note"]
            assert [p["word"] for p in client.get("/api/pronunciations").json()] == ["Kael"]
        if version >= 8:
            voices = {c["name"]: c["voiceId"] for c in client.get(f"/api/documents/{DOC}/characters").json()}
            assert voices["Ann"] == "kokoro:alpha"
    # Migrating again (the same list, or a merge that re-runs it) is a no-op; the app's own first-run
    # bookkeeping on the documents table is kept apart from what the migrations do.
    settled = _rows(settings.database_path)
    Database(settings.database_path).migrate()
    assert _rows(settings.database_path) == settled


def test_a_fresh_database_is_at_the_current_version(tmp_path: Path) -> None:
    database = Database(tmp_path / "fresh.sqlite3")
    database.migrate()
    with sqlite3.connect(database.path) as conn:
        assert conn.execute("PRAGMA user_version").fetchone()[0] == CURRENT
        assert conn.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
        assert "word_timing" in {row[1] for row in conn.execute("PRAGMA table_info(audio_cache)")}
        assert "edited_markdown" in {row[1] for row in conn.execute("PRAGMA table_info(document_sources)")}
        assert "language" in {row[1] for row in conn.execute("PRAGMA table_info(document_details)")}
    assert tables >= ADDED


def test_markdown_migration_keeps_an_existing_source_byte_for_byte(tmp_path: Path) -> None:
    database = Database(tmp_path / "existing.sqlite3")
    _at_version(database.path, 23)
    source = b"\xef\xbb\xbf# A note\r\n\r\nPrivate.  \r\nA second line."
    with database.connect() as conn:
        conn.execute("UPDATE documents SET file_type='md', filename='Old.MARKDOWN' WHERE id=?", (DOC,))
        conn.execute("INSERT INTO document_sources VALUES (?, ?, '{}')", (DOC, source))
    database.migrate()
    with database.connect() as conn:
        saved = conn.execute("SELECT * FROM document_sources WHERE document_id=?", (DOC,)).fetchone()
        assert tuple(saved) == (DOC, source, "{}", None)
        assert conn.execute("PRAGMA user_version").fetchone()[0] == CURRENT
        assert conn.execute("PRAGMA foreign_key_check").fetchall() == []


def test_existing_manuscript_keeps_last_save_as_earliest_known_date(tmp_path: Path) -> None:
    database = Database(tmp_path / "existing.sqlite3")
    _at_version(database.path, 24)
    draft = "f" * 32
    chapters = json.dumps([{"id": "a" * 32, "title": "Café", "text": "One line.  \n另一行"}])
    with database.connect() as conn:
        conn.execute("INSERT INTO manuscripts VALUES (?, 'Original', 'Nia', 4, ?, ?)", (draft, NOW, chapters))
        conn.execute("INSERT INTO manuscripts VALUES (?, 'First draft', '', 1, ?, ?)", ("1" * 32, NOW, chapters))
    database.migrate()
    with database.connect() as conn:
        row = conn.execute("SELECT * FROM manuscripts WHERE id=?", (draft,)).fetchone()
        assert (row["revision"], row["chapters"], row["updated_at"], row["created_at"]) == (4, chapters, NOW, NOW)
        assert (row["created_at_inferred"], row["revision_reason"], row["word_count"]) == (1, "saved", None)
        early = conn.execute("SELECT * FROM manuscripts WHERE revision=1").fetchone()
        assert (early["created_at_inferred"], early["revision_reason"]) == (0, "created")
        assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
