# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Find related books, passages and other items in the local app.

Scope: Bounded SQLite search, relevance across result types and exact navigation targets.
Does NOT belong: Help content, screen navigation or recommending online resources.
"""

from __future__ import annotations

import sqlite3
from collections.abc import Iterable, Iterator
from threading import Event
from time import monotonic
from typing import Literal

from ltts.common import ApiModel
from ltts.container import Services
from ltts.discovery.ranking import LABEL_LIMIT, MAX_WORDS, content_query, matching_offset, rank, words

HitKind = Literal[
    "document", "work", "content", "voice", "character", "cast", "bookmark", "comment", "tag", "pronunciation", "media"
]
MAX_SECONDS = 0.60
SNIPPET_LIMIT = 160

# These reads are live, so renamed documents, edited notes and voice names never wait for a reindex.
# Readers see small excerpts even on a match in a long note or sentence.
_METADATA = """
SELECT 'document' AS kind, d.id AS id, d.title AS title, x.author AS subtitle,
       d.filename AS match_text, d.id AS document_id, NULL AS segment_idx
FROM documents AS d LEFT JOIN document_details AS x ON x.document_id = d.id
UNION ALL
SELECT 'character', a.value, a.value, d.title, NULL, d.id, MIN(a.segment_idx)
FROM segment_annotations AS a JOIN documents AS d ON d.id = a.document_id
WHERE a.value <> '' AND (
    a.kind = 'speaker_override' OR (a.kind = 'speaker' AND NOT EXISTS (
        SELECT 1 FROM segment_annotations AS choice
        WHERE choice.document_id = a.document_id AND choice.segment_idx = a.segment_idx
          AND choice.kind = 'speaker_override'
    ))
)
GROUP BY a.document_id, a.value
UNION ALL
SELECT 'character', c.name, c.name, d.title, NULL, d.id, NULL
FROM document_characters AS c JOIN documents AS d ON d.id = c.document_id
UNION ALL
SELECT 'character', a.name, a.name, d.title || ' · ' || a.alias, a.alias, d.id, NULL
FROM character_aliases AS a JOIN documents AS d ON d.id = a.document_id
UNION ALL
SELECT 'cast', id, name, NULL, NULL, NULL, NULL FROM cast_presets
UNION ALL
SELECT 'bookmark', b.id, d.title, b.note, s.text, d.id, b.segment_idx
FROM bookmarks AS b JOIN documents AS d ON d.id = b.document_id
JOIN segments AS s ON s.document_id = b.document_id AND s.idx = b.segment_idx
UNION ALL
SELECT 'comment', c.id, d.title, c.body, c.quote, d.id,
       CASE WHEN c.detached=0 THEN (SELECT MIN(s.idx) FROM segments s
            WHERE s.document_id=d.id AND s.section_idx=c.section_idx
            AND (c.paragraph_idx IS NULL OR s.paragraph_idx=c.paragraph_idx)) END
FROM document_comments AS c JOIN documents AS d ON d.id=c.document_id WHERE c.searchable=1 AND :include_host_data
UNION ALL
SELECT 'tag', t.tag, t.tag, d.title, NULL, d.id, NULL
FROM document_tags AS t JOIN documents AS d ON d.id = t.document_id
UNION ALL
SELECT 'pronunciation', p.id, p.word,
       CASE WHEN d.title IS NULL THEN p.say_as ELSE p.say_as || ' · ' || d.title END,
       NULL, p.document_id, NULL
FROM pronunciations AS p LEFT JOIN documents AS d ON d.id = p.document_id
UNION ALL
SELECT 'media', id, name, CASE kind WHEN 'music' THEN 'Music' ELSE 'Sound effect' END, tags_json, NULL, NULL
FROM imported_media WHERE :include_host_data
"""

_CONTENT = """
SELECT 'content' AS kind, s.document_id || ':' || s.idx AS id, d.title,
       s.text AS subtitle, s.document_id, s.idx AS segment_idx
FROM (SELECT rowid, rank FROM discovery_text WHERE discovery_text MATCH ? ORDER BY rank LIMIT ?) AS matches
JOIN discovery_segment_refs AS r ON r.id = matches.rowid
JOIN segments AS s ON s.document_id = r.document_id AND s.idx = r.segment_idx
JOIN documents AS d ON d.id = r.document_id
ORDER BY matches.rank, matches.rowid
"""


class SearchHit(ApiModel):
    kind: HitKind
    id: str
    title: str
    subtitle: str | None = None
    document_id: str | None = None
    segment_idx: int | None = None


class DiscoveryResults(ApiModel):
    hits: list[SearchHit]
    partial: bool = False


class SearchBudget:
    """Bound work when a large library is queried or a user quickly replaces a query."""

    def __init__(self, disconnected: Event, *, include_host_data: bool = True):
        self.include_host_data = include_host_data
        self.disconnected = disconnected
        self.deadline = monotonic() + MAX_SECONDS

    def done(self) -> bool:
        return self.disconnected.is_set() or monotonic() >= self.deadline


def _excerpt(value: str | None, tokens: tuple[str, ...], limit: int) -> str | None:
    if value is None or len(value) <= limit:
        return value
    # Keep some context before the word. Locating it in the original text keeps offsets correct
    # even when the normalized spelling has a different length.
    start = min(max(0, matching_offset(value, tokens) - limit // 3), len(value) - limit)
    stop = start + limit
    prefix = "…" if start else ""
    suffix = "…" if stop < len(value) else ""
    return prefix + value[start:stop].strip() + suffix


def _from_row(row: sqlite3.Row, tokens: tuple[str, ...], limit: int = LABEL_LIMIT) -> SearchHit:
    return SearchHit(
        kind=row["kind"], id=row["id"], title=row["title"], subtitle=_excerpt(row["subtitle"], tokens, limit),
        document_id=row["document_id"], segment_idx=row["segment_idx"],
    )  # fmt: skip


def _catalogues(services: Services) -> Iterator[tuple[SearchHit, str]]:
    for voice in services.engines.voices():
        subtitle = f"{voice.engine_id.title()} · {voice.language}"
        if not voice.available:
            subtitle += " · Download required"
        yield SearchHit(kind="voice", id=voice.id, title=voice.name, subtitle=subtitle), voice.category
    for tag in services.preferences.dialogue_words():
        yield SearchHit(kind="tag", id=tag, title=tag, subtitle="Dialogue recognition"), ""
    if services.catalog.enabled():
        for work in services.catalog.list_all():
            if not work.hidden and work.document_id is None:
                yield (
                    SearchHit(kind="work", id=work.work_id, title=work.title, subtitle=", ".join(work.authors)),
                    work.sort_title,
                )


def _best(groups: dict[HitKind, list[tuple[int, SearchHit]]], score: int, hit: SearchHit, limit: int) -> None:
    group = groups.setdefault(hit.kind, [])
    for index, (current, saved) in enumerate(group):
        if (saved.id, saved.document_id) == (hit.id, hit.document_id):
            if current <= score:
                return
            del group[index]
            break
    group.append((score, hit))
    group.sort(key=lambda item: (item[0], item[1].title.casefold(), item[1].id, item[1].document_id or ""))
    del group[limit:]


def _score(tokens: tuple[str, ...], labels: Iterable[tuple[str | None, int]]) -> int:
    ranks = (scored + penalty for label, penalty in labels if label and (scored := rank(tokens, label)) >= 0)
    return min(ranks, default=-1)


def search(
    services: Services, query: str, limit: int, disconnected: Event, *, include_host_data: bool = True
) -> DiscoveryResults:
    tokens = words(query)[:MAX_WORDS]
    if not tokens or disconnected.is_set():
        return DiscoveryResults(hits=[])

    budget = SearchBudget(disconnected, include_host_data=include_host_data)
    groups: dict[HitKind, list[tuple[int, SearchHit]]] = {}
    for hit, alternate in _catalogues(services):
        if budget.done():
            break
        score = _score(tokens, ((hit.title, 0), (hit.subtitle, 4), (alternate, 4)))
        if score >= 0:
            _best(groups, score, hit, limit)

    content = _search_database(services, query, tokens, limit, budget, groups)
    hits = [hit for group in groups.values() for _, hit in group]
    return DiscoveryResults(hits=hits + content, partial=budget.done())


def _search_database(
    services: Services,
    query: str,
    tokens: tuple[str, ...],
    limit: int,
    budget: SearchBudget,
    groups: dict[HitKind, list[tuple[int, SearchHit]]],
) -> list[SearchHit]:
    content: list[SearchHit] = []
    with services.db.connect() as conn:
        conn.set_progress_handler(budget.done, 1000)
        try:
            if expression := content_query(query):
                rows = conn.execute(_CONTENT, (expression, limit))
                content = [_from_row(row, tokens, SNIPPET_LIMIT) for row in rows]
            for row in conn.execute(_METADATA, {"include_host_data": budget.include_host_data}):
                if budget.done():
                    break
                score = _score(tokens, ((row["title"], 0), (row["subtitle"], 4), (row["match_text"], 4)))
                if score >= 0:
                    _best(groups, score, _from_row(row, tokens), limit)
        except sqlite3.OperationalError as exc:
            if exc.sqlite_errorcode != sqlite3.SQLITE_INTERRUPT:
                raise
    return content
