# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Introduce manuscript timestamps and deduplicated historical chapters.

Scope: Forward schema migration that retains the last saved text from existing installations.
Does NOT belong: Reading drafts, computing word counts or applying version retention.
"""

MANUSCRIPT_HISTORY_SCHEMA = """
ALTER TABLE manuscripts ADD COLUMN created_at TEXT NOT NULL DEFAULT '';
ALTER TABLE manuscripts ADD COLUMN created_at_inferred INTEGER NOT NULL DEFAULT 0;
ALTER TABLE manuscripts ADD COLUMN word_count INTEGER;
ALTER TABLE manuscripts ADD COLUMN revision_reason TEXT NOT NULL DEFAULT 'saved';
UPDATE manuscripts
SET created_at=updated_at,
    created_at_inferred=(revision>1),
    revision_reason=CASE WHEN revision=1 THEN 'created' ELSE 'saved' END;

CREATE TABLE IF NOT EXISTS manuscript_revisions (
    manuscript_id TEXT NOT NULL REFERENCES manuscripts(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    saved_at TEXT NOT NULL,
    title TEXT NOT NULL,
    author TEXT NOT NULL,
    chapter_count INTEGER NOT NULL,
    word_count INTEGER NOT NULL,
    reason TEXT NOT NULL CHECK(reason IN ('created', 'saved', 'restored')),
    PRIMARY KEY(manuscript_id, revision)
);
CREATE TABLE IF NOT EXISTS manuscript_chapter_bodies (
    manuscript_id TEXT NOT NULL REFERENCES manuscripts(id) ON DELETE CASCADE,
    digest TEXT NOT NULL,
    text TEXT NOT NULL,
    byte_size INTEGER NOT NULL,
    PRIMARY KEY(manuscript_id, digest)
);
CREATE TABLE IF NOT EXISTS manuscript_revision_chapters (
    manuscript_id TEXT NOT NULL,
    revision INTEGER NOT NULL,
    position INTEGER NOT NULL,
    chapter_id TEXT NOT NULL,
    title TEXT NOT NULL,
    body_digest TEXT NOT NULL,
    PRIMARY KEY(manuscript_id, revision, position),
    FOREIGN KEY(manuscript_id, revision) REFERENCES manuscript_revisions(manuscript_id, revision) ON DELETE CASCADE,
    FOREIGN KEY(manuscript_id, body_digest) REFERENCES manuscript_chapter_bodies(manuscript_id, digest)
);
CREATE INDEX manuscript_revision_bodies ON manuscript_revision_chapters(manuscript_id, body_digest);
"""
