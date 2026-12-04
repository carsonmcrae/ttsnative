# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: How each sentence of a document is read: the reader's choices, its characters and its context.

Scope: Sentence annotations (``segment_annotations``, one row per sentence and kind: ``voice``,
``effect``, ``sound``, ``style``, ``take``, ``pause`` in ms, ``speak_as`` from speech marks, ``speaker``
(the character a bundled book's preset says speaks a quoted line the analysis can't attribute), ``skip``
with its reason, and the cleanup's ``footnotes``, ``citations`` and ``cleanup`` finds, see ``cleanup_store.py``),
validated by a registry so a new kind needs no new table; nothing is written into the text. The cast
(``document_cast``): a dialogue voice, and whether quoted speech in a narrated sentence is voiced apart.
Plans a sentence for synthesis: its voice is its own, else its tagged character's (``casting.py``), else
the dialogue voice for quoted speech, else the reader's; its style is its own or what ``delivery.py``
reads from the context. A revision string changes with every edit, so players fetch new audio.
Does NOT belong: Synthesis, effects, the analysis itself (``delivery.py``) or HTTP (``styling_router.py``).
"""

from __future__ import annotations

import hashlib
import json
import threading
from collections import OrderedDict
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from typing import Any, Literal

from pydantic import Field

from ltts.common import VOICE_ID_PATTERN, ApiModel
from ltts.db import Database
from ltts.documents.cast_aliases import read_aliases
from ltts.documents.cleanup import SKIP_REASONS, SkipReason
from ltts.documents.cleanup_store import MARKERS, Annotation, is_pairs, is_record
from ltts.documents.delivery import Line, Sentence, analyse
from ltts.documents.ignored_text import IgnoredTextStore, restore_empty_sentence
from ltts.documents.narration_rules import MAX_PAUSE_MS, ActiveRules, NarrationRulesStore, RuleEffects
from ltts.documents.page_cleanup import PAGE_EDGE_KIND, PAGE_EDGE_VALUES
from ltts.documents.quote_overrides import (
    QUOTE_SPEAKERS,
    CastLineUpdate,
    QuoteChoices,
    QuoteTarget,
    is_quote_choices,
    quote_choice,
    quote_choices,
    quote_key,
)
from ltts.effects import EFFECTS, Effect
from ltts.errors import ConflictError

Sound = Literal["laugh", "chuckle", "sigh", "gasp", "cough", "clear throat", "sniff", "groan", "shush"]
Style = Literal["narration", "question", "lively", "dialogue", "calm"]
SOUNDS: tuple[str, ...] = ("laugh", "chuckle", "sigh", "gasp", "cough", "clear throat", "sniff", "groan", "shush")
STYLES: tuple[str, ...] = ("narration", "question", "lively", "dialogue", "calm")
MAX_STYLED = 5_000  # sentences changed in one request
MAX_TAKE = 999
_ANALYSED = 8  # documents whose analysis is kept in memory


def _int_in(low: int, high: int) -> Callable[[str], bool]:
    return lambda value: value.isdigit() and low <= int(value) <= high


# Each kind and how its stored value is checked; anything else is refused before it reaches the database.
KINDS: dict[str, Callable[[str], bool]] = {
    "voice": lambda value: len(value) <= 120 and value.count(":") == 1,
    "effect": lambda value: value in EFFECTS,
    "sound": lambda value: value in SOUNDS,
    "style": lambda value: value in STYLES,
    "take": _int_in(1, MAX_TAKE),
    "pause": _int_in(0, MAX_PAUSE_MS),
    "speak_as": lambda value: len(value) <= 4_000,
    "speaker": lambda value: 0 < len(value) <= 60,  # the character a curated preset says speaks this line
    "speaker_override": lambda value: len(value) <= 60,  # empty explicitly uses the dialogue voice
    QUOTE_SPEAKERS: is_quote_choices,
    "skip": lambda value: value in SKIP_REASONS,  # not read: a reason the cleanup found, or "manual"
    "footnotes": is_pairs,  # footnote markers left unread: (written, spoken) replacements
    "citations": is_pairs,  # citation markers left unread: (marker, "") replacements
    "cleanup": is_record,  # what the import's cleanup found, kept so it can be applied again
    PAGE_EDGE_KIND: lambda value: value in PAGE_EDGE_VALUES,
}
_FIELDS = {"voice_id": "voice", "effect": "effect", "sound": "sound", "style": "style", "take": "take",
           "pause_ms": "pause"}  # fmt: skip


def checked_annotations(rows: list[Annotation]) -> list[Annotation]:
    """Check import-time annotations against the same constraints as edits."""
    for _, kind, value in rows:
        if not KINDS[kind](value):
            raise ValueError(f"invalid {kind} annotation")
    return rows


class SegmentStyleOut(ApiModel):
    index: int
    voice_id: str | None = None
    effect: Effect | None = None
    sound: Sound | None = None
    style: Style | None = None
    take: int | None = None
    pause_ms: int | None = None
    skip: SkipReason | None = None  # left out of playback and exports, and why


class DocumentStylesOut(ApiModel):
    segments: list[SegmentStyleOut]
    dialogue_voice_id: str | None
    split_dialogue: bool = True  # quoted speech inside a narrated sentence gets the dialogue voice
    revision: str  # changes whenever any styling of the document changes


class SegmentStyleUpdate(ApiModel):
    """Set the given fields on the given sentences; a field sent as null clears it, one left out is kept."""

    indexes: list[int] = Field(min_length=1, max_length=MAX_STYLED)
    voice_id: str | None = Field(default=None, max_length=120, pattern=VOICE_ID_PATTERN)
    effect: Effect | None = None
    sound: Sound | None = None
    style: Style | None = None
    take: int | None = Field(default=None, ge=1, le=MAX_TAKE)
    pause_ms: int | None = Field(default=None, ge=0, le=MAX_PAUSE_MS)
    skip: bool | None = None  # true: skip the sentences when reading (by hand); false or null: read them


class CastUpdate(ApiModel):
    dialogue_voice_id: str | None = Field(default=None, max_length=120, pattern=VOICE_ID_PATTERN)
    split_dialogue: bool | None = None


@dataclass(frozen=True, slots=True)
class PartPlan:
    """A piece of a sentence read by its own voice (the quoted speech inside narration)."""

    text: str
    voice_id: str
    start: int = 0  # code-point offset in the original sentence


@dataclass(frozen=True, slots=True)
class SegmentPlan:
    voice_id: str
    effect: Effect | None = None
    sound: Sound | None = None
    style: str | None = None  # the speaking style a studio voice reads it in
    steady: bool = False  # headings, lists and announcements read evenly
    take: int = 0  # 0 is the sentence's first take
    pause_ms: int | None = None  # instead of the usual pause after the sentence
    replacements: tuple[tuple[str, str], ...] = ()  # (written, spoken) for this sentence only
    parts: tuple[PartPlan, ...] = ()  # narration and quoted speech voiced separately
    rules: RuleEffects = field(default_factory=RuleEffects)


@dataclass(frozen=True, slots=True)
class _CastVoices:
    narrator: str
    dialogue: str | None
    characters: dict[str, str]
    split: bool


class StylingStore:
    def __init__(
        self,
        db: Database,
        sentences: Callable[[str], Sequence[Sentence]] | None = None,
        dialogue_words: Callable[[], tuple[str, ...]] | None = None,
    ):
        self._db = db
        self.narration_rules = NarrationRulesStore(db)
        self.ignored_text = IgnoredTextStore(db)
        self._sentences = sentences or (lambda _document_id: ())
        self._dialogue_words = dialogue_words or (lambda: ())
        self._analysed: OrderedDict[str, tuple[tuple[tuple[str, ...], dict[str, str], int], dict[int, Line]]] = (
            OrderedDict()
        )
        self._lock = threading.Lock()

    # -- reading ---------------------------------------------------------------
    def _rows(self, document_id: str) -> dict[int, dict[str, str]]:
        with self._db.connect() as conn:
            rows = conn.execute(
                "SELECT segment_idx, kind, value FROM segment_annotations WHERE document_id = ? ORDER BY segment_idx",
                (document_id,),
            ).fetchall()
        found: dict[int, dict[str, str]] = {}
        for row in rows:
            found.setdefault(row["segment_idx"], {})[row["kind"]] = row["value"]
        return found

    def _cast(self, document_id: str) -> tuple[str | None, bool]:
        with self._db.connect() as conn:
            row = conn.execute(
                "SELECT dialogue_voice_id, split_dialogue FROM document_cast WHERE document_id = ?", (document_id,)
            ).fetchone()
        return (row["dialogue_voice_id"], bool(row["split_dialogue"])) if row else (None, True)

    def get(self, document_id: str) -> DocumentStylesOut:
        segments = []
        speakers = {}
        quote_speakers = {}
        skipped = self.skipped(document_id)
        for index, kinds in self._rows(document_id).items():
            if "speaker_override" in kinds or "speaker" in kinds:
                speakers[index] = self.speaker_for(kinds)
            if QUOTE_SPEAKERS in kinds:
                quote_speakers[index] = kinds[QUOTE_SPEAKERS]
            values: dict[str, Any] = {field: kinds.get(kind) for field, kind in _FIELDS.items()}
            values["take"] = int(values["take"]) if values["take"] else None
            values["pause_ms"] = int(values["pause_ms"]) if values["pause_ms"] is not None else None
            values["skip"] = kinds.get("skip", "manual" if index in skipped else None)
            if any(value is not None for value in values.values()):
                segments.append(SegmentStyleOut(index=index, **values))
        dialogue, split = self._cast(document_id)
        state = (
            [s.model_dump() for s in segments],
            speakers,
            dialogue,
            split,
            self._dialogue_words(),
            self.aliases(document_id),
        )
        revision_state = (*state, quote_speakers) if quote_speakers else state
        digest = hashlib.sha256(repr(revision_state).encode()).hexdigest()
        return DocumentStylesOut(
            segments=segments, dialogue_voice_id=dialogue, split_dialogue=split, revision=digest[:16]
        )

    # -- changing --------------------------------------------------------------
    def update(self, document_id: str, update: SegmentStyleUpdate) -> DocumentStylesOut:
        changes = {kind: getattr(update, field) for field, kind in _FIELDS.items() if field in update.model_fields_set}
        if "skip" in update.model_fields_set:
            changes["skip"] = "manual" if update.skip else None  # a reader's own skip outlasts undoing the cleanup
        with self._db.connect() as conn:
            for index in sorted(set(update.indexes)):
                for kind, value in changes.items():
                    self._write(conn, document_id, index, kind, None if value is None else str(value))
                    if kind == "skip" and value is None:
                        restore_empty_sentence(conn, document_id, index)
        return self.get(document_id)

    def skipped(self, document_id: str) -> set[int]:
        """The sentences left out of playback and exports."""
        return self.ignored_text.export_snapshot(document_id)[1]

    def annotate(self, document_id: str, index: int, kind: str, value: str | None) -> None:
        """Set (or with None clear) one kind on one sentence, such as speech marks found at import."""
        with self._db.connect() as conn:
            self._write(conn, document_id, index, kind, value)

    def correct_speaker(
        self, document_id: str, index: int, speaker: str | None, *, expected: str | None, check_expected: bool
    ) -> None:
        with self._db.connect() as conn:
            if check_expected:
                conn.execute("BEGIN IMMEDIATE")
                row = conn.execute(
                    "SELECT value FROM segment_annotations "
                    "WHERE document_id = ? AND segment_idx = ? AND kind = 'speaker_override'",
                    (document_id, index),
                ).fetchone()
                if (row["value"] if row else None) != expected:
                    raise ConflictError(
                        "This speaker changed in another view. Review the new value.", code="speaker_changed"
                    )
            self._write(conn, document_id, index, "speaker_override", speaker)

    def correct_quote(
        self,
        document_id: str,
        index: int,
        sentence: str,
        quote: QuoteTarget,
        update: CastLineUpdate,
    ) -> None:
        with self._db.connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                "SELECT text FROM segments WHERE document_id = ? AND idx = ?", (document_id, index)
            ).fetchone()
            if row is None or row["text"] != sentence:
                raise ConflictError("The quoted text changed. Review the new text.", code="quote_changed")
            previous = conn.execute(
                "SELECT value FROM segment_annotations WHERE document_id = ? AND segment_idx = ? AND kind = ?",
                (document_id, index, QUOTE_SPEAKERS),
            ).fetchone()
            saved = quote_choices({QUOTE_SPEAKERS: previous["value"]} if previous else {})
            key = quote_key(quote.start, quote.end)
            current = saved.get(key)
            before = current[1] if current is not None and current[0] == quote.text else None
            if "expected_speaker" in update.model_fields_set and before != update.expected_speaker:
                raise ConflictError(
                    "This speaker changed in another view. Review the new value.", code="speaker_changed"
                )
            if update.speaker is None:
                saved.pop(key, None)
            else:
                saved[key] = (quote.text, update.speaker)
            self._write(conn, document_id, index, QUOTE_SPEAKERS, json.dumps(saved, sort_keys=True) if saved else None)

    @staticmethod
    def _write(conn: Any, document_id: str, index: int, kind: str, value: str | None) -> None:
        if value is None:
            conn.execute(
                "DELETE FROM segment_annotations WHERE document_id = ? AND segment_idx = ? AND kind = ?",
                (document_id, index, kind),
            )
            return
        if kind not in KINDS or not KINDS[kind](value):
            raise ValueError(f"invalid {kind} annotation")
        conn.execute(
            "INSERT INTO segment_annotations (document_id, segment_idx, kind, value) VALUES (?, ?, ?, ?) "
            "ON CONFLICT(document_id, segment_idx, kind) DO UPDATE SET value = excluded.value",
            (document_id, index, kind, value),
        )

    def set_cast(self, document_id: str, update: CastUpdate) -> DocumentStylesOut:
        current, split = self._cast(document_id)
        dialogue = update.dialogue_voice_id if "dialogue_voice_id" in update.model_fields_set else current
        if update.split_dialogue is not None:
            split = update.split_dialogue
        with self._db.connect() as conn:
            conn.execute(
                "INSERT INTO document_cast (document_id, dialogue_voice_id, split_dialogue) VALUES (?, ?, ?) "
                "ON CONFLICT(document_id) DO UPDATE SET dialogue_voice_id = excluded.dialogue_voice_id, "
                "split_dialogue = excluded.split_dialogue",
                (document_id, dialogue, int(split)),
            )
        return self.get(document_id)

    # -- planning --------------------------------------------------------------
    def aliases(self, document_id: str) -> dict[str, str]:
        with self._db.connect() as conn:
            return read_aliases(conn, document_id)

    def invalidate_analysis(self, document_id: str) -> None:
        with self._lock:
            self._analysed.pop(document_id, None)

    def lines(self, document_id: str) -> dict[int, Line]:
        """The document's delivery analysis, kept for the last few documents read."""
        tags = self._dialogue_words()
        with self._db.connect() as conn:
            aliases = read_aliases(conn, document_id)
            revision = conn.execute(
                "SELECT MAX(version) FROM paragraph_edits WHERE document_id=?", (document_id,)
            ).fetchone()[0]
        inputs = (tags, aliases, int(revision or 0))
        with self._lock:
            cached = self._analysed.get(document_id)
            if cached is not None and cached[0] == inputs:
                self._analysed.move_to_end(document_id)
                return cached[1]
        analysed = analyse(self._sentences(document_id), tags, aliases=aliases)
        with self._lock:
            self._analysed[document_id] = (inputs, analysed)
            self._analysed.move_to_end(document_id)
            while len(self._analysed) > _ANALYSED:
                self._analysed.popitem(last=False)
        return analysed

    @staticmethod
    def speaker_for(kinds: dict[str, str], detected: str | None = None) -> str | None:
        return kinds.get("speaker_override", kinds.get("speaker", detected)) or None

    def speaker_choices(self, document_id: str, span: range | None = None) -> dict[int, dict[str, str]]:
        """User corrections and curated character names, optionally limited to a section."""
        bounds = span if span is not None else range(0, 2**63 - 1)
        with self._db.connect() as conn:
            rows = conn.execute(
                """SELECT segment_idx, kind, value FROM segment_annotations
                   WHERE document_id = ? AND segment_idx >= ? AND segment_idx < ?
                     AND kind IN ('speaker_override', 'speaker', ?)""",
                (document_id, bounds.start, bounds.stop, QUOTE_SPEAKERS),
            ).fetchall()
        found: dict[int, dict[str, str]] = {}
        for index, kind, value in rows:
            found.setdefault(index, {})[kind] = value
        return found

    def plan(
        self,
        document_id: str,
        index: int,
        text: str,
        voice_id: str,
        characters: dict[str, str] | None = None,
        *,
        rule_snapshot: ActiveRules | None = None,
    ) -> SegmentPlan:
        """Who reads a sentence and how (see the module docs for the order voices are chosen in)."""
        with self._db.connect() as conn:
            rows = conn.execute(
                "SELECT kind, value FROM segment_annotations WHERE document_id = ? AND segment_idx = ?",
                (document_id, index),
            )
            kinds: dict[str, str] = {row["kind"]: row["value"] for row in rows}
            rules = self.narration_rules.for_segment(
                conn,
                document_id,
                index,
                explicit_style="style" in kinds,
                explicit_pause="pause" in kinds,
                snapshot=rule_snapshot,
            )
        line = (
            self.lines(document_id).get(index)
            or analyse([Sentence(index, 0, "paragraph", text)], self._dialogue_words())[index]
        )
        dialogue_voice, split = self._cast(document_id)
        voice, parts = _voices(line, kinds, _CastVoices(voice_id, dialogue_voice, characters or {}, split))
        # Markers go first: "war¹" is no longer the word a pronunciation of "war" is looking for.
        pairs = [pair for kind in (*MARKERS, "speak_as") if kind in kinds for pair in json.loads(kinds[kind])]
        replacements = tuple((written, spoken) for written, spoken in pairs)
        return SegmentPlan(
            voice_id=voice,
            effect=kinds.get("effect"),  # type: ignore[arg-type]  # validated on write
            sound=kinds.get("sound"),  # type: ignore[arg-type]
            style=kinds.get("style") or line.style,
            steady=line.steady,
            take=int(kinds.get("take") or 0),
            pause_ms=int(kinds["pause"]) if "pause" in kinds else None,
            replacements=replacements,
            parts=parts,
            rules=rules,
        )


def _split_voices(
    line: Line,
    voices: _CastVoices,
    fallback: str,
    choices: QuoteChoices,
    *,
    automatic: bool,
) -> tuple[PartPlan, ...]:
    parts = []
    for part in line.parts:
        voice = voices.narrator
        if part.quoted:
            manual = quote_choice(choices, part)
            if manual is not None:
                voice = voices.characters.get(manual) or voices.dialogue or voices.narrator
            else:
                voice = (voices.characters.get(part.speaker or "") if automatic else None) or fallback
        parts.append(PartPlan(part.text, voice, part.start))
    return tuple(parts)


def _voices(line: Line, kinds: dict[str, str], voices: _CastVoices) -> tuple[str, tuple[PartPlan, ...]]:
    """Who reads a sentence, and who reads each part when its quoted speech is voiced apart from the narration."""
    own = kinds.get("voice")
    if own:
        return own, ()
    speaker_voice = voices.characters.get(StylingStore.speaker_for(kinds, line.speaker) or "") or voices.dialogue
    choices = quote_choices(kinds)
    manual = bool(choices) and any(quote_choice(choices, part) is not None for part in line.parts if part.quoted)
    if line.parts and (voices.split or manual):
        automatic = voices.split and "speaker_override" not in kinds and "speaker" not in kinds
        parts = _split_voices(line, voices, speaker_voice or voices.narrator, choices, automatic=automatic)
        if any(part.voice_id != voices.narrator for part in parts):
            return voices.narrator, parts
    if manual:
        return voices.narrator, ()
    if (line.dialogue or "speaker" in kinds or "speaker_override" in kinds) and speaker_voice:
        return speaker_voice, ()
    return voices.narrator, ()
