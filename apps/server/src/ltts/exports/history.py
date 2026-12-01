# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Search and page export history from local jobs.

Scope: Stable, bounded pages of inactive jobs, with resumable ones first.
Does NOT belong: Active queue ordering, export execution or the HTTP contract.
"""

from __future__ import annotations

import unicodedata

from ltts.db import Database
from ltts.exports.capacity import KIND
from ltts.jobs import JobOut, job_from_row

_STATUS_WORDS = {"succeeded": "ready"}
_FORMAT_WORDS = {"m4b": "audiobook", "epub": "read-along"}

_PAGE = """
WITH matching AS (
    SELECT id, created_at, CASE WHEN status IN ('paused', 'failed', 'interrupted') THEN 0 ELSE 1 END AS grouping
    FROM jobs
    WHERE kind = :kind AND status NOT IN ('queued', 'running')
      AND (:query = '' OR export_matches(
            json_extract(payload_json, '$.title'), json_extract(result_json, '$.filename'),
            json_extract(payload_json, '$.format'), status))
), page AS (
    SELECT * FROM matching ORDER BY grouping, created_at DESC, id DESC LIMIT :limit OFFSET :offset
), totals AS (
    SELECT count(*) AS total FROM matching
)
SELECT jobs.*, totals.total
FROM totals LEFT JOIN page ON TRUE LEFT JOIN jobs ON jobs.id = page.id
ORDER BY page.grouping, page.created_at DESC, page.id DESC
"""


def _fold(text: str) -> str:
    return unicodedata.normalize("NFC", text).casefold()


def page(db: Database, query: str, offset: int, limit: int) -> tuple[list[JobOut], int]:
    terms = tuple(_fold(query).split())

    def matches(title: str | None, filename: str | None, format_id: str | None, status: str) -> int:
        audio_format = format_id or "mp3"  # defaults used by export requests before explicit format
        text = _fold(" ".join((
            title or "Untitled export",
            filename or "",
            audio_format,
            _FORMAT_WORDS.get(audio_format, ""),
            status,
            _STATUS_WORDS.get(status, ""),
        )))  # fmt: skip
        return int(all(term in text for term in terms))

    with db.connect() as connection:
        connection.create_function("export_matches", 4, matches, deterministic=True)
        rows = connection.execute(
            _PAGE, {"kind": KIND, "query": " ".join(terms), "offset": offset, "limit": limit}
        ).fetchall()
    return [job_from_row(row) for row in rows if row["id"] is not None], int(rows[0]["total"])
