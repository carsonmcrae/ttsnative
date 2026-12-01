# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Decide how existing manuscript segments should be read, with their quotation context.

Scope: Attribute actual quote spans, keep uncertain speaker clues separate from assignments, and
choose a delivery style. Does NOT belong: Changing segment indexes, cast persistence or synthesis.
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from functools import lru_cache
from itertools import groupby
from typing import Literal

from ltts.documents.dialogue_grammar import (
    CALM,
    DIALOGUE,
    LIVELY,
    NARRATION,
    QUESTION,
    SpeechTag,
    Verb,
    action_subject,
    alias_key,
    lexicon,
    speech_tag,
)
from ltts.documents.quotation_spans import Quotations, Span, append_span

Evidence = Literal[
    "speech_tag", "quote_continuation", "nearby_action", "adjacent_dialogue", "pronoun", "conflicting_tags"
]
_CLOSERS = "\"')] ”’»"
_QUOTE_END = frozenset(".!?…")
_TAG_END = (",", ":", ";", "—", "–")
_INTERJECTION = re.compile(r"^(oh|ah|wow|hey|no|yes|ouch|oops|ha|whoa|hooray|alas|what|ugh)\b[\s,!.?]*", re.I)
_LIST_ITEM = re.compile(r"^\s*(?:[-*•–]|(?:\d{1,3}|[a-z])[.)]|\((?:\d{1,3}|[a-z])\))\s+")
_ANNOUNCEMENT = re.compile(
    r"^(attention|ladies and gentlemen|now boarding|please note|warning|this is an announcement)\b", re.I
)
_DASH_TAG = re.compile(r"[,—]\s*")
_TAG_BRIDGE = re.compile(r",\s+(?:and|but)\s+", re.I)
_SCENE_BREAK = re.compile(r"(?:(?:\s*[*#_—–-]){3,}|⁂)")
_tags = lru_cache(maxsize=8)(lexicon)


@dataclass(frozen=True, slots=True)
class Part:
    text: str
    quoted: bool
    speaker: str | None = None
    start: int = 0
    end: int = 0


@dataclass(frozen=True, slots=True)
class Line:
    """How one existing segment should be read."""

    style: str
    steady: bool = False
    speaker: str | None = None  # one speaker for the entire set of quoted spans, when they agree
    parts: tuple[Part, ...] = ()  # mixed narration and speech, or different quote spans
    dialogue: bool = False
    suggestion: str | None = None
    evidence: Evidence | None = None


@dataclass(frozen=True, slots=True)
class Sentence:
    index: int
    paragraph: int
    kind: str
    text: str
    section: int | None = None


@dataclass(frozen=True, slots=True)
class _Match:
    tag: SpeechTag
    index: int


@dataclass(frozen=True, slots=True)
class _Quote:
    speaker: str | None = None
    match: _Match | None = None
    conflict: bool = False


class _Paragraph:
    def __init__(self, tags: Mapping[tuple[str, ...], Verb], aliases: Mapping[str, str]):
        self._tags = tags
        self.aliases = aliases
        self._scanner = Quotations()
        self._matches: dict[int, list[_Match]] = {}
        self._previous_closed: int | None = None

    def _record(self, quote: int, tag: SpeechTag, index: int) -> None:
        self._matches.setdefault(quote, []).append(_Match(tag, index))

    def _dash(self, text: str) -> list[Span]:
        """Recognize line-leading em-dash dialogue only when an explicit speech tag grounds it."""
        start = len(text) - len(text.lstrip())
        if not text[start:].startswith("—"):
            return []
        for delimiter in reversed(list(_DASH_TAG.finditer(text, start + 1))):
            if speech_tag(text[delimiter.end() :], self._tags, self.aliases, leading=False) is None:
                continue
            spans: list[Span] = []
            end = delimiter.start() + (text[delimiter.start()] == ",")
            append_span(spans, text, start + 1, end, self._scanner.next_quote(), closed=True)
            append_span(spans, text, delimiter.end(), len(text))
            return spans
        return []

    def read(self, sentence: Sentence) -> list[Span]:
        spans = self._dash(sentence.text) or self._scanner.scan(sentence.text)
        if self._previous_closed is not None and len(spans) == 1 and spans[0].quote is None:
            self._detached(spans[0].text, sentence.index)
        for position, span in enumerate(spans):
            if span.quote is None:
                previous = spans[position - 1] if position else None
                following = spans[position + 1] if position + 1 < len(spans) else None
                self._adjacent(span, previous, following, sentence.index)
        self._previous_closed = _closed_quote(spans)
        return spans

    def _detached(self, text: str, index: int) -> None:
        number = self._previous_closed
        if number is None or number in self._matches:
            return
        tag = speech_tag(text, self._tags, self.aliases, leading=False)
        if tag is not None:
            self._matches[number] = [_Match(tag, index)]

    def _bridge(self, text: str) -> tuple[SpeechTag, SpeechTag] | None:
        for connector in _TAG_BRIDGE.finditer(text):
            left = speech_tag(text[: connector.start()], self._tags, self.aliases, leading=False)
            right = speech_tag(text[connector.end() :], self._tags, self.aliases, leading=True)
            if left is not None and right is not None:
                return left, right
        return None

    def _adjacent(self, span: Span, previous: Span | None, following: Span | None, index: int) -> None:
        left_quote = previous.quote if previous is not None and previous.closed else None
        right_quote = following.quote if following is not None and span.text.endswith(_TAG_END) else None
        if left_quote is not None and right_quote is not None:
            bridge = self._bridge(span.text)
            if bridge is not None:
                self._record(left_quote, bridge[0], index)
                self._record(right_quote, bridge[1], index)
                return
        if left_quote is not None:
            after = speech_tag(span.text, self._tags, self.aliases, leading=False)
            if after is not None:
                self._record(left_quote, after, index)
        if right_quote is not None:
            before = speech_tag(span.text, self._tags, self.aliases, leading=True)
            if before is not None:
                self._record(right_quote, before, index)

    def quotes(self) -> dict[int, _Quote]:
        return {number: _resolve(matches) for number, matches in self._matches.items()}


def _closed_quote(spans: list[Span]) -> int | None:
    last = spans[-1] if spans else None
    return last.quote if last and last.closed and last.text[-1] in _QUOTE_END else None


def _resolve(matches: list[_Match]) -> _Quote:
    named = {alias_key(match.tag.speaker) for match in matches if match.tag.speaker is not None}
    if len(named) > 1:
        return _Quote(conflict=True)
    chosen = next((match for match in matches if match.tag.speaker is not None), matches[0])
    return _Quote(chosen.tag.speaker, chosen)


def _style(text: str, spans: list[Span], tag: SpeechTag | None) -> str:
    spoken = " ".join(span.text for span in spans if span.quote is not None) or text
    last = spoken.rstrip(_CLOSERS)[-1:]
    tag_tone = tag.style if tag is not None else DIALOGUE
    if tag_tone == CALM:
        return CALM
    if tag_tone == QUESTION or last == "?":
        return QUESTION
    if tag_tone == LIVELY or last == "!":
        return LIVELY
    if len(spoken.split()) <= 3 and _INTERJECTION.match(spoken):
        return LIVELY
    if text.startswith("(") and text.rstrip(" .!?").endswith(")"):
        return CALM
    return DIALOGUE if any(span.quote is not None for span in spans) else NARRATION


def _parts(spans: list[Span], quotes: Mapping[int, _Quote]) -> tuple[Part, ...]:
    # Leave single-piece clips unchanged. Offsets refer to the original stored segment.
    if len(spans) < 2:
        return ()
    return tuple(
        Part(span.text, span.quote is not None, quotes.get(span.quote, _Quote()).speaker, span.start, span.end)
        if span.quote is not None
        else Part(span.text, False, None, span.start, span.end)
        for span in spans
    )


def _suggestion(
    spans: list[Span], preceding: str, previous_speaker: str | None, aliases: Mapping[str, str]
) -> tuple[str | None, Evidence | None]:
    actions = (preceding, *(span.text for span in spans if span.quote is None))
    names = {alias_key(name): name for text in actions if (name := action_subject(text, aliases)) is not None}
    reason: Evidence = "nearby_action" if names else "adjacent_dialogue"
    if previous_speaker:
        names.setdefault(alias_key(previous_speaker), previous_speaker)
    if len(names) != 1:
        return None, None
    return next(iter(names.values())), reason


def _evidence(resolved: tuple[_Quote, ...], index: int) -> Evidence | None:
    if any(quote.conflict for quote in resolved):
        return "conflicting_tags"
    matches = [quote.match for quote in resolved if quote.match is not None]
    if any(match.tag.speaker is not None for match in matches):
        return "speech_tag" if any(match.index == index for match in matches) else "quote_continuation"
    return "pronoun" if any(match.tag.pronoun is not None for match in matches) else None


def _line(
    sentence: Sentence,
    spans: list[Span],
    quotes: Mapping[int, _Quote],
    preceding: str,
    previous_speaker: str | None,
    aliases: Mapping[str, str],
) -> Line:
    text = sentence.text.strip()
    steady = bool(_LIST_ITEM.match(text) or _ANNOUNCEMENT.match(text) or (text.isupper() and len(text) > 8))
    resolved = tuple(quotes.get(span.quote, _Quote()) for span in spans if span.quote is not None)
    tag = next((quote.match.tag for quote in resolved if quote.match is not None), None)
    owners = {quote.speaker for quote in resolved}
    speaker = next(iter(owners)) if len(owners) == 1 else None
    evidence = _evidence(resolved, sentence.index)
    suggested, reason = (
        _suggestion(spans, preceding, previous_speaker, aliases)
        if owners == {None} and evidence != "conflicting_tags"
        else (None, None)
    )
    return Line(
        _style(text, spans, tag),
        steady,
        speaker,
        _parts(spans, quotes) if resolved else (),
        bool(resolved),
        suggested,
        reason or evidence,
    )


def _paragraph(
    sentences: Sequence[Sentence], tags: Mapping[tuple[str, ...], Verb], aliases: Mapping[str, str]
) -> dict[int, Line]:
    paragraph = _Paragraph(tags, aliases)
    scanned = [(sentence, paragraph.read(sentence)) for sentence in sentences]
    quotes = paragraph.quotes()
    lines: dict[int, Line] = {}
    preceding = ""
    previous_speaker: str | None = None
    for sentence, spans in scanned:
        line = _line(sentence, spans, quotes, preceding, previous_speaker, aliases)
        lines[sentence.index] = line
        preceding = "" if line.dialogue else sentence.text
        previous_speaker = line.speaker
    return lines


def _scene_boundary(sentence: Sentence) -> bool:
    return sentence.kind == "heading" or _SCENE_BREAK.fullmatch(sentence.text.strip()) is not None


def analyse(
    sentences: Sequence[Sentence], custom_tags: tuple[str, ...] = (), aliases: Mapping[str, str] | None = None
) -> dict[int, Line]:
    """Attribute quotes inside the original sections and paragraphs, never across a scene boundary."""
    tags = _tags(custom_tags)
    names = {alias_key(name): canonical for name, canonical in (aliases or {}).items()}
    lines: dict[int, Line] = {}
    for (_section, _paragraph_index, scene_boundary), group in groupby(
        sentences, key=lambda sentence: (sentence.section, sentence.paragraph, _scene_boundary(sentence))
    ):
        if scene_boundary:
            lines.update((sentence.index, Line(NARRATION, steady=True)) for sentence in group)
        else:
            lines.update(_paragraph(list(group), tags, names))
    return lines


def characters(lines: Mapping[int, Line]) -> list[tuple[str, int]]:
    """The speakers dialogue tags name, with their number of attributed segments."""
    counts: Counter[str] = Counter()
    for line in lines.values():
        speakers = {part.speaker for part in line.parts if part.speaker}
        if line.speaker is not None:
            speakers.add(line.speaker)
        counts.update(sorted(speakers))
    return counts.most_common()
