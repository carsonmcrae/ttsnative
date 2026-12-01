# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Add an immutable import source, a paragraph change journal and private comments.

Scope: Migration 21. Legacy reading text remains available without reimporting or copying books.
Does NOT belong: Applying edits or generating destination files.
"""

DOCUMENT_EDITS = """
CREATE TABLE IF NOT EXISTS document_sources (
    document_id TEXT NOT NULL UNIQUE REFERENCES documents(id) ON DELETE CASCADE,
    content BLOB NOT NULL,
    formatting TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS paragraph_edits (
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    section_idx INTEGER NOT NULL,
    paragraph_idx INTEGER NOT NULL,
    kind TEXT NOT NULL,
    before_text TEXT NOT NULL,
    after_text TEXT NOT NULL,
    created_at TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    action TEXT NOT NULL DEFAULT 'edit',
    cleanup_before TEXT NOT NULL DEFAULT '[]',
    PRIMARY KEY (document_id, version)
);
CREATE INDEX IF NOT EXISTS edits_by_paragraph ON paragraph_edits(document_id, section_idx, paragraph_idx, version);
CREATE TABLE IF NOT EXISTS paragraph_origins (
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    paragraph_idx INTEGER NOT NULL,
    origin_idx INTEGER NOT NULL,
    PRIMARY KEY (document_id, paragraph_idx)
);
CREATE TABLE IF NOT EXISTS document_comments (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    section_idx INTEGER NOT NULL,
    paragraph_idx INTEGER,
    quote TEXT NOT NULL DEFAULT '',
    quote_offset INTEGER NOT NULL DEFAULT 0,
    detached INTEGER NOT NULL DEFAULT 0,
    body TEXT NOT NULL,
    searchable INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT
);
CREATE INDEX IF NOT EXISTS comments_by_document ON document_comments(document_id);
"""
