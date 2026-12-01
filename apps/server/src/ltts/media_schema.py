# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Migrate the library to schema version 22.

Scope: Store audio metadata and section assignments with cascading deletes.
Does NOT belong: Reading, validating or changing managed files.
"""

MEDIA_SCHEMA = """
CREATE TABLE IF NOT EXISTS imported_media (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK(kind IN ('music','effect')),
    name TEXT NOT NULL,
    tags_json TEXT NOT NULL DEFAULT '[]',
    volume INTEGER NOT NULL DEFAULT 75,
    fade_ms INTEGER NOT NULL DEFAULT 0,
    loop INTEGER NOT NULL DEFAULT 0,
    digest TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    duration_seconds REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS media_by_digest ON imported_media(digest);
CREATE TABLE IF NOT EXISTS media_assignments (
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    section_idx INTEGER NOT NULL DEFAULT -1,
    kind TEXT NOT NULL,
    media_id TEXT NOT NULL REFERENCES imported_media(id) ON DELETE CASCADE,
    PRIMARY KEY(document_id, section_idx, kind)
);
"""
