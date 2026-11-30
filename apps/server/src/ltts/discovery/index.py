# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Keep a local full-text index of imported book passages.

Scope: Schema, one-time backfill and transactional insert, update and delete triggers.
Does NOT belong: Serving or ranking query results.
"""

# The explicit IDs stay stable across SQLite compaction. FTS stores terms and posting lists; the
# original text lives in segments, and is read only for the highest-ranked matching segments.
SEGMENT_INDEX = """
CREATE TABLE IF NOT EXISTS discovery_segment_refs (
    id INTEGER PRIMARY KEY,
    document_id TEXT NOT NULL,
    segment_idx INTEGER NOT NULL,
    UNIQUE (document_id, segment_idx)
);
CREATE VIRTUAL TABLE IF NOT EXISTS discovery_text USING fts5(
    text, content='', tokenize='unicode61', prefix='3 4'
);
INSERT OR IGNORE INTO discovery_segment_refs (document_id, segment_idx)
    SELECT document_id, idx FROM segments;
INSERT INTO discovery_text (discovery_text) VALUES ('delete-all');
INSERT INTO discovery_text (rowid, text)
    SELECT r.id, s.text FROM discovery_segment_refs AS r
    JOIN segments AS s ON s.document_id = r.document_id AND s.idx = r.segment_idx;

CREATE TRIGGER IF NOT EXISTS discovery_segment_insert AFTER INSERT ON segments BEGIN
    INSERT INTO discovery_segment_refs (document_id, segment_idx) VALUES (new.document_id, new.idx);
    INSERT INTO discovery_text (rowid, text) VALUES (last_insert_rowid(), new.text);
END;
CREATE TRIGGER IF NOT EXISTS discovery_segment_update AFTER UPDATE OF text, idx, document_id ON segments BEGIN
    INSERT INTO discovery_text (discovery_text, rowid, text)
        SELECT 'delete', id, old.text FROM discovery_segment_refs
        WHERE document_id = old.document_id AND segment_idx = old.idx;
    UPDATE discovery_segment_refs SET document_id = new.document_id, segment_idx = new.idx
        WHERE document_id = old.document_id AND segment_idx = old.idx;
    INSERT INTO discovery_text (rowid, text)
        SELECT id, new.text FROM discovery_segment_refs
        WHERE document_id = new.document_id AND segment_idx = new.idx;
END;
CREATE TRIGGER IF NOT EXISTS discovery_segment_delete AFTER DELETE ON segments BEGIN
    INSERT INTO discovery_text (discovery_text, rowid, text)
        SELECT 'delete', id, old.text FROM discovery_segment_refs
        WHERE document_id = old.document_id AND segment_idx = old.idx;
    DELETE FROM discovery_segment_refs WHERE document_id = old.document_id AND segment_idx = old.idx;
END;
"""
