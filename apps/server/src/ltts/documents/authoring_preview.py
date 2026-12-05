# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Reuse a pristine reading snapshot for an identical authoring preview.

Scope: Persist advisory preview provenance and identify whether the corresponding copy is unchanged.
Does NOT belong: Changing an existing document, removing copies or owning playback.
"""

from __future__ import annotations

import hashlib
import json
import sqlite3
import threading
from dataclasses import dataclass

from ltts.db import Database

# The marker is written along with the document. Loading a preview does not count as opening it in
# the Reader. Also check durable customizations, since bookmarks and some Library actions can be
# applied directly to the snapshot. Ordinary playback progress does not disqualify a preview.
_PRISTINE = """
SELECT d.title, d.sections_json, d.source_sha256, ds.edited_markdown,
       dd.author, dd.narrator, dd.description, dd.language,
       (SELECT json_group_array(json_array(segment_idx, kind, value)) FROM (
           SELECT segment_idx, kind, value FROM segment_annotations WHERE document_id = :id
           ORDER BY segment_idx, kind
       )),
       (SELECT json_group_array(json_array(paragraph_idx, indentation)) FROM (
           SELECT paragraph_idx, indentation FROM paragraph_indents WHERE document_id = :id
           ORDER BY paragraph_idx
       ))
FROM documents d
LEFT JOIN document_details dd ON dd.document_id = d.id
JOIN document_sources ds ON ds.document_id = d.id
WHERE d.id = :id AND d.last_opened_at IS NULL AND NOT EXISTS (
    SELECT 1 FROM bookmarks WHERE document_id = :id
    UNION ALL SELECT 1 FROM paragraph_edits WHERE document_id = :id
    UNION ALL SELECT 1 FROM document_comments WHERE document_id = :id
    UNION ALL SELECT 1 FROM document_cast WHERE document_id = :id
    UNION ALL SELECT 1 FROM document_characters WHERE document_id = :id
    UNION ALL SELECT 1 FROM character_aliases WHERE document_id = :id
    UNION ALL SELECT 1 FROM pronunciations WHERE document_id = :id
    UNION ALL SELECT 1 FROM document_narration_rules WHERE document_id = :id
    UNION ALL SELECT 1 FROM document_presets WHERE document_id = :id
    UNION ALL SELECT 1 FROM sound_effects WHERE document_id = :id
    UNION ALL SELECT 1 FROM media_assignments WHERE document_id = :id
    UNION ALL SELECT 1 FROM document_shelf WHERE document_id = :id
    UNION ALL SELECT 1 FROM document_genres WHERE document_id = :id
    UNION ALL SELECT 1 FROM document_tags WHERE document_id = :id
    UNION ALL SELECT 1 FROM collection_documents WHERE document_id = :id
)
"""
_LOCKS = tuple(threading.Lock() for _ in range(32))


def _fingerprint(conn: sqlite3.Connection, document_id: str) -> str | None:
    row = conn.execute(_PRISTINE, {"id": document_id}).fetchone()
    return hashlib.sha256(json.dumps(tuple(row)).encode()).hexdigest() if row is not None else None


@dataclass(frozen=True, slots=True)
class AuthoringPreview:
    scope: str
    identity: str

    @property
    def key(self) -> str:
        return f"manuscript-preview/v1/{self.scope}"

    def lock(self) -> threading.Lock:
        """Serialize creation for the same scope without holding the database during extraction."""
        return _LOCKS[hash(self.key) % len(_LOCKS)]

    def record(self, conn: sqlite3.Connection, document_id: str) -> None:
        state = _fingerprint(conn, document_id)
        conn.execute(
            "INSERT OR REPLACE INTO preferences (key, value_json) VALUES (?, json_array(?, ?, ?))",
            (self.key, self.identity, document_id, state),
        )

    def reusable_document(self, db: Database) -> str | None:
        with db.connect() as conn:
            conn.execute("BEGIN")
            row = conn.execute(
                "SELECT json_extract(value_json, '$[1]') AS document_id, json_extract(value_json, '$[2]') AS state "
                "FROM preferences WHERE key = ? AND json_extract(value_json, '$[0]') = ?",
                (self.key, self.identity),
            ).fetchone()
            if row is None or not row["state"] or _fingerprint(conn, row["document_id"]) != row["state"]:
                return None
            return str(row["document_id"])
