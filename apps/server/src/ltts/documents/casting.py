# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: A document's characters and the voices that play them, with casts saved for reuse.

Scope: Lists the characters the delivery analysis found (names that dialogue tags give speakers,
with how many lines each speaks and a sample line), and the names the reader added by hand. Stores
which voice plays each character (``document_characters``), and saves a document's cast as a
reusable preset (``cast_presets``) for another book in a series. A book’s aliases apply only in attribution contexts.
Does NOT belong: Finding speakers (``delivery.py``), planning sentences (``styling.py``) or HTTP.
"""

from __future__ import annotations

import json
import sqlite3
from collections import Counter
from collections.abc import Iterator
from typing import Literal

from pydantic import Field

from ltts.common import VOICE_ID_PATTERN, ApiModel, new_id, utc_now
from ltts.db import Database
from ltts.documents.cast_aliases import NAME_LIMIT, CharacterAliasesUpdate, merge_aliases, read_aliases, replace_aliases
from ltts.documents.delivery import Line
from ltts.documents.quote_overrides import QUOTE_SPEAKERS, CastLineUpdate, QuoteTarget, quote_choice, quote_choices
from ltts.documents.repository import DocumentRepository
from ltts.documents.schemas import SegmentOut
from ltts.documents.styling import StylingStore
from ltts.errors import AppError, ConflictError, NotFoundError

MAX_CHARACTERS = 200
REVIEW_PAGE_SIZE = 20
CastSource = Literal["detected", "manual", "preset", "unassigned"]


class CharacterOut(ApiModel):
    name: str
    lines: int  # sentences the analysis gives this speaker (0 for a name added by hand)
    sample: str | None
    voice_id: str | None
    aliases: list[str] = Field(default_factory=list)


class SectionCharacterOut(ApiModel):
    name: str
    voice_id: str | None
    indexes: list[int]


class CharacterAssignment(ApiModel):
    name: str = Field(min_length=1, max_length=NAME_LIMIT)
    voice_id: str | None = Field(default=None, max_length=120, pattern=VOICE_ID_PATTERN)  # None removes the voice


class CastReviewQuote(QuoteTarget):
    speaker: str | None
    manual_speaker: str | None
    source: CastSource


class CastReviewLine(ApiModel):
    index: int
    text: str
    speaker: str | None
    suggested_speaker: str | None
    source: CastSource
    before: str | None = None
    after: str | None = None
    section_index: int | None = None
    section_title: str | None = None
    detected_speakers: list[str] = Field(default_factory=list)
    evidence: str | None = None
    quotes: list[CastReviewQuote] = Field(default_factory=list)


class CastReviewPage(ApiModel):
    lines: list[CastReviewLine]
    total: int
    page_size: int


class CastPresetIn(ApiModel):
    name: str = Field(min_length=1, max_length=80)


class CastPresetOut(ApiModel):
    id: str
    name: str
    characters: dict[str, str]
    created_at: str
    aliases: dict[str, str] = Field(default_factory=dict)


class CastingStore:
    def __init__(self, db: Database, styling: StylingStore, documents: DocumentRepository):
        self._db = db
        self._styling = styling
        self._documents = documents

    def voices(self, document_id: str) -> dict[str, str]:
        """The voice playing each character, for sentence planning."""
        with self._db.connect() as conn:
            rows = conn.execute(
                "SELECT name, voice_id FROM document_characters WHERE document_id = ?", (document_id,)
            ).fetchall()
        return {row["name"]: row["voice_id"] for row in rows}

    def list_for(self, document_id: str) -> list[CharacterOut]:
        choices = self._styling.speaker_choices(document_id)
        found: Counter[str] = Counter()
        first: dict[str, int] = {}
        for index, line in self._styling.lines(document_id).items():
            for speaker in _speakers(choices.get(index, {}), line):
                found[speaker] += 1
                first.setdefault(speaker, index)
        assigned = self.voices(document_id)
        aliases: dict[str, list[str]] = {}
        for alias, name in self._styling.aliases(document_id).items():
            aliases.setdefault(name, []).append(alias)
        texts = {s.index: s.text for s in self._documents.segments_detail(document_id)} if found else {}
        ranked = [name for name, _ in found.most_common(MAX_CHARACTERS)]
        extra = sorted((assigned.keys() | aliases.keys()) - set(ranked))
        return [
            CharacterOut(
                name=name,
                lines=found[name],
                sample=texts.get(first.get(name, -1)),
                voice_id=assigned.get(name),
                aliases=aliases.get(name, []),
            )
            for name in (*ranked, *extra)
        ]

    def section_characters(self, document_id: str, section_index: int) -> list[SectionCharacterOut]:
        span = self._documents.section_span(document_id, section_index)
        choices = self._styling.speaker_choices(document_id, span)
        lines = self._styling.lines(document_id)
        found: dict[str, list[int]] = {}
        for index in span:
            line = lines.get(index)
            if line is None:
                continue
            speakers = _speakers(choices.get(index, {}), line)
            for speaker in speakers:
                found.setdefault(speaker, []).append(index)
        assigned = self.voices(document_id)
        return [
            SectionCharacterOut(name=name, voice_id=assigned.get(name), indexes=found[name])
            for name in sorted(found, key=lambda name: (-len(found[name]), name.casefold(), name))
        ]

    def review(
        self,
        document_id: str,
        offset: int,
        unassigned: bool,
        *,
        query: str = "",
        section: int | None = None,
        target_index: int | None = None,
    ) -> CastReviewPage:
        document = self._documents.get(document_id, opened=False)
        chapters = {chapter.index: chapter.title for chapter in document.sections}
        segments = {segment.index: segment for segment in self._documents.segments_detail(document_id)}
        choices = self._styling.speaker_choices(document_id)
        needle = " ".join(query.split()).casefold()
        page = []
        total = 0
        for segment, line, kinds in self._review_candidates(document_id, segments, choices, section, target_index):
            speaker = self._styling.speaker_for(kinds, line.speaker)
            source = _source(kinds, line)
            suggestion = line.suggestion if source == "unassigned" else None
            quotes = _review_quotes(kinds, line) if QUOTE_SPEAKERS in kinds else None
            if unassigned and not _has_unassigned(source, quotes):
                continue
            names = sorted(_speakers(kinds, line, quotes=quotes))
            if not _matches_review_query(needle, segment.text, names, suggestion):
                continue
            if offset <= total < offset + REVIEW_PAGE_SIZE:
                page.append(
                    CastReviewLine(
                        index=segment.index,
                        text=segment.text,
                        speaker=speaker,
                        suggested_speaker=suggestion,
                        source=source,
                        section_index=segment.section_index,
                        section_title=chapters.get(segment.section_index),
                        detected_speakers=names,
                        evidence=line.evidence,
                        quotes=quotes if quotes is not None else _review_quotes(kinds, line),
                        before=_nearby(segments, segment, -1),
                        after=_nearby(segments, segment, 1),
                    )
                )
            total += 1
        return CastReviewPage(lines=page, total=total, page_size=REVIEW_PAGE_SIZE)

    def _review_candidates(
        self,
        document_id: str,
        segments: dict[int, SegmentOut],
        choices: dict[int, dict[str, str]],
        section: int | None,
        target_index: int | None,
    ) -> Iterator[tuple[SegmentOut, Line, dict[str, str]]]:
        for index, line in self._styling.lines(document_id).items():
            if target_index is not None and index != target_index:
                continue
            segment = segments[index]
            kinds = choices.get(index, {})
            if _reviewable(line, kinds, segment, section):
                yield segment, line, kinds

    def correct_speaker(self, document_id: str, index: int, body: CastLineUpdate) -> None:
        line = self._styling.lines(document_id)[index]
        if body.quote is not None:
            self._correct_quote(document_id, index, line, body, body.quote)
            return
        choices = self._styling.speaker_choices(document_id)
        if not line.dialogue and index not in choices:
            raise AppError("Choose a sentence with dialogue.", code="not_dialogue")
        self._styling.correct_speaker(
            document_id,
            index,
            body.speaker,
            expected=body.expected_speaker,
            check_expected="expected_speaker" in body.model_fields_set,
        )

    def _correct_quote(
        self, document_id: str, index: int, line: Line, body: CastLineUpdate, quote: QuoteTarget
    ) -> None:
        sentence, _ = self._documents.segment(document_id, index)
        if sentence[quote.start : quote.end] != quote.text or not any(
            part.quoted and (part.start, part.end, part.text) == (quote.start, quote.end, quote.text)
            for part in line.parts
        ):
            raise ConflictError("The quoted text changed. Review the new text.", code="quote_changed")
        self._styling.correct_quote(document_id, index, sentence, quote, body)

    def set_aliases(self, document_id: str, update: CharacterAliasesUpdate) -> list[CharacterOut]:
        with self._db.connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            replace_aliases(conn, document_id, update)
        return self.list_for(document_id)

    def assign(self, document_id: str, assignment: CharacterAssignment) -> list[CharacterOut]:
        with self._db.connect() as conn:
            _assign(conn, document_id, assignment)
        return self.list_for(document_id)

    # -- presets ---------------------------------------------------------------
    def presets(self) -> list[CastPresetOut]:
        with self._db.connect() as conn:
            rows = conn.execute("SELECT * FROM cast_presets ORDER BY created_at DESC").fetchall()
        return [
            CastPresetOut(
                id=r["id"],
                name=r["name"],
                characters=json.loads(r["mapping_json"]),
                created_at=r["created_at"],
                aliases=json.loads(r["aliases_json"]),
            )
            for r in rows
        ]

    def save_preset(self, document_id: str, preset: CastPresetIn) -> CastPresetOut:
        mapping = self.voices(document_id)
        preset_id = new_id()
        with self._db.connect() as conn:
            conn.execute(
                "INSERT INTO cast_presets (id, name, mapping_json, created_at, aliases_json) VALUES (?, ?, ?, ?, ?)",
                (
                    preset_id,
                    preset.name.strip(),
                    json.dumps(mapping),
                    utc_now(),
                    json.dumps(read_aliases(conn, document_id)),
                ),
            )
        return next(p for p in self.presets() if p.id == preset_id)

    def apply_preset(self, document_id: str, preset_id: str) -> list[CharacterOut]:
        preset = next((p for p in self.presets() if p.id == preset_id), None)
        if preset is None:
            raise NotFoundError("That saved cast no longer exists.", code="cast_preset_not_found")
        with self._db.connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            merge_aliases(conn, document_id, preset.aliases)
            for name, voice in preset.characters.items():
                _assign(conn, document_id, CharacterAssignment(name=name, voice_id=voice))
        return self.list_for(document_id)

    def delete_preset(self, preset_id: str) -> None:
        with self._db.connect() as conn:
            conn.execute("DELETE FROM cast_presets WHERE id = ?", (preset_id,))


def _assign(conn: sqlite3.Connection, document_id: str, assignment: CharacterAssignment) -> None:
    name = " ".join(assignment.name.split())
    if assignment.voice_id is None:
        conn.execute("DELETE FROM document_characters WHERE document_id = ? AND name = ?", (document_id, name))
    else:
        conn.execute(
            "INSERT INTO document_characters (document_id, name, voice_id) VALUES (?, ?, ?) "
            "ON CONFLICT(document_id, name) DO UPDATE SET voice_id = excluded.voice_id",
            (document_id, name, assignment.voice_id),
        )


def _reviewable(line: Line, kinds: dict[str, str], segment: SegmentOut, section: int | None) -> bool:
    speaker_marked = "speaker_override" in kinds or "speaker" in kinds
    return (line.dialogue or speaker_marked) and (section is None or section == segment.section_index)


def _nearby(segments: dict[int, SegmentOut], segment: SegmentOut, step: int) -> str | None:
    neighbor = segments.get(segment.index + step)
    return neighbor.text if neighbor and neighbor.section_index == segment.section_index else None


def _speakers(kinds: dict[str, str], line: Line, *, quotes: list[CastReviewQuote] | None = None) -> set[str]:
    if QUOTE_SPEAKERS in kinds:
        resolved = quotes if quotes is not None else _review_quotes(kinds, line)
        if resolved:
            return {quote.speaker for quote in resolved if quote.speaker}
    named = StylingStore.speaker_for(kinds, line.speaker)
    if named:
        return {named}
    if "speaker_override" in kinds:
        return set()
    return {part.speaker for part in line.parts if part.speaker is not None}


def _selection_source(kinds: dict[str, str], detected: bool) -> CastSource:
    if "speaker_override" in kinds:
        return "manual"
    if "speaker" in kinds:
        return "preset"
    return "detected" if detected else "unassigned"


def _source(kinds: dict[str, str], line: Line) -> CastSource:
    named_parts = bool(line.parts) and line.dialogue and all(part.speaker for part in line.parts if part.quoted)
    return _selection_source(kinds, bool(line.speaker) or named_parts)


def _has_unassigned(source: CastSource, quotes: list[CastReviewQuote] | None) -> bool:
    return any(quote.source == "unassigned" for quote in quotes) if quotes else source == "unassigned"


def _matches_review_query(needle: str, text: str, names: list[str], suggestion: str | None) -> bool:
    return not needle or any(needle in value.casefold() for value in (text, *names, suggestion or ""))


def _review_quotes(kinds: dict[str, str], line: Line) -> list[CastReviewQuote]:
    choices = quote_choices(kinds)
    result = []
    for part in line.parts:
        if not part.quoted:
            continue
        manual = quote_choice(choices, part)
        speaker = StylingStore.speaker_for(kinds, part.speaker) if manual is None else manual or None
        source = _selection_source(kinds, part.speaker is not None) if manual is None else "manual"
        result.append(
            CastReviewQuote(
                start=part.start, end=part.end, text=part.text, speaker=speaker, manual_speaker=manual, source=source
            )
        )
    return result
