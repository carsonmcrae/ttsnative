# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Decide, locally and deterministically, how each sentence of a document should be read.

Scope: Reads the document in order, with each sentence's context (its kind, its paragraph, a quotation
still open from an earlier sentence), and gives every sentence its speaking style (narration, question,
lively, dialogue or calm), whether it wants a steadier delivery (headings, lists, announcements), the
speaker a dialogue tag names ("…," said Nicole / Nicole asked, "…") and its quoted and unquoted parts,
so narration and dialogue can be voiced separately. Tags shape the style (whispered → calm, shouted →
lively, asked → question), as do parentheses, interjections and punctuation. Adjacent actions can
suggest a speaker for review without changing the cast's voice assignment.
Does NOT belong: Voices, synthesis or storage; ``styling.py`` combines this with the user's choices.
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass, replace
from functools import lru_cache

NARRATION, QUESTION, LIVELY, DIALOGUE, CALM = "narration", "question", "lively", "dialogue", "calm"
OPEN_QUOTES = '"\N{LEFT DOUBLE QUOTATION MARK}\N{LEFT-POINTING DOUBLE ANGLE QUOTATION MARK}'
CLOSE_QUOTES = '"\N{RIGHT DOUBLE QUOTATION MARK}\N{RIGHT-POINTING DOUBLE ANGLE QUOTATION MARK}'
_CLOSERS = (
    "\"')] \N{RIGHT DOUBLE QUOTATION MARK}\N{RIGHT SINGLE QUOTATION MARK}\N{RIGHT-POINTING DOUBLE ANGLE QUOTATION MARK}"
)
_QUIET_VERBS = (
    "whispered", "whispers", "murmured", "murmurs", "muttered", "mutters",
    "breathed", "breathes", "sighed", "sighs", "mumbled", "mumbles",
    "hissed", "hisses", "sobbed", "sobs", "wept", "weeps",
    "chuckled", "chuckles", "pleaded", "pleads", "begged", "begs",
    "rasped", "rasps", "crooned", "croons", "purred", "purrs", "cooed", "coos", "hummed", "hums",
    "groaned", "groans", "moaned", "moans", "wheezed", "wheezes", "whimpered", "whimpers",
    "stammered", "stammers", "stuttered", "stutters", "quavered", "quavers", "mused", "muses",
)  # fmt: skip
_LOUD_VERBS = (
    "shouted", "shouts", "yelled", "yells", "screamed", "screams", "cried", "cries",
    "exclaimed", "exclaims", "snapped", "snaps", "roared", "roars", "bellowed", "bellows",
    "laughed", "laughs", "shrieked", "shrieks", "called", "calls",
    "commanded", "commands", "growled", "growls", "barked", "barks", "gasped", "gasps",
    "boomed", "booms", "thundered", "thunders", "bawled", "bawls", "hollered", "hollers",
    "screeched", "screeches", "yowled", "yowls", "cheered", "cheers", "whooped", "whoops",
)  # fmt: skip
_ASK_VERBS = (
    "asked", "asks", "wondered", "wonders", "inquired", "inquires",
    "enquired", "enquires", "demanded", "demands", "queried", "queries", "questioned", "questions",
    "requested", "requests", "probed", "probes",
)  # fmt: skip
_SAY_VERBS = (
    "said", "says", "replied", "replies", "answered", "answers", "added", "adds", "told", "tells",
    "continued", "continues", "explained", "explains", "agreed", "agrees", "began", "begins",
    "insisted", "insists", "offered", "offers", "admitted", "admits", "remarked", "remarks",
    "repeated", "repeats", "warned", "warns", "promised", "promises", "joked", "jokes",
    "teased", "teases", "suggested", "suggests", "declared", "declares", "stated", "states",
    "observed", "observes", "noted", "notes", "responded", "responds", "reported", "reports",
    "announced", "announces", "asserted", "asserts", "assured", "assures",
    "confirmed", "confirms", "conceded", "concedes", "confessed", "confesses",
    "acknowledged", "acknowledges", "disagreed", "disagrees", "objected", "objects",
    "corrected", "corrects", "reminded", "reminds", "interjected", "interjects",
    "interrupted", "interrupts", "retorted", "retorts", "blurted", "blurts", "protested", "protests",
    "cautioned", "cautions", "vowed", "vows", "threatened", "threatens", "insulted", "insults",
    "taunted", "taunts", "scolded", "scolds", "informed", "informs", "divulged", "divulges",
    "revealed", "reveals", "recited", "recites", "intoned", "intones", "pronounced", "pronounces",
    "uttered", "utters", "articulated", "articulates", "echoed", "echoes", "concluded", "concludes",
    "grumbled", "grumbles", "grunted", "grunts", "sang", "sings", "read", "reads",
)  # fmt: skip
_SPEECH = (*_QUIET_VERBS, *_LOUD_VERBS, *_ASK_VERBS, *_SAY_VERBS)
_NAME = r"[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ'\N{RIGHT SINGLE QUOTATION MARK}-]+"
_NAME_WORDS = rf"{_NAME}(?: {_NAME}){{0,3}}"
_NOT_NAMES = frozenset(
    {
        "he",
        "she",
        "they",
        "it",
        "i",
        "we",
        "you",
        "the",
        "a",
        "an",
        "his",
        "her",
        "their",
        "then",
        "and",
        "but",
        "so",
        "someone",
        "somebody",
        "everyone",
        "nobody",
        "this",
        "that",
        "those",
        "these",
    }
)
_TITLED_NAME = rf"(?:[Tt]he\s+)?({_NAME_WORDS})"
_PRONOUN = r"(?i:he|she|they|it|i|we|you)"
_SUBJECT = rf"(?:[Tt]he\s+)?({_NAME_WORDS}|{_PRONOUN})"
_ACTION = re.compile(rf"\W*{_TITLED_NAME}\s+([a-z][a-z'-]+)(?:\s+[^.!?…]+)?[,.!?…]*$")
_ACTION_IRREGULAR = frozenset({"stood", "sat", "rose", "met", "held", "took", "put", "turned", "ran", "shook"})
_QUOTE_END = re.compile(rf"[.!?…][{re.escape(CLOSE_QUOTES)}]$")
_INTERJECTION = re.compile(r"^(oh|ah|wow|hey|no|yes|ouch|oops|ha|whoa|hooray|alas|what|ugh)\b[\s,!.?]*", re.I)
_LIST_ITEM = re.compile(r"^\s*(?:[-*\N{BULLET}\N{EN DASH}]|\(?\d{1,3}[.)]|\(?[a-z][.)])\s+")
_ANNOUNCEMENT = re.compile(
    r"^(attention|ladies and gentlemen|now boarding|please note|warning|this is an announcement)\b", re.I
)


@lru_cache(maxsize=8)
def _tags(custom: tuple[str, ...]) -> tuple[re.Pattern[str], re.Pattern[str]]:
    """Literal user tags come first when one is a longer phrase starting with a common verb."""
    words = {*_SPEECH, *custom}
    verbs = "|".join(map(re.escape, sorted(words, key=lambda word: (-len(word), word))))
    tag = rf"(?:{_SUBJECT}\s+({verbs})|({verbs})\s+{_SUBJECT})"
    return re.compile(rf"^\W*{tag}\b(?!['’-])"), re.compile(rf"\b{tag}\W*$")


@dataclass(frozen=True, slots=True)
class Part:
    text: str
    quoted: bool


@dataclass(frozen=True, slots=True)
class Line:
    """How one sentence should be read."""

    style: str
    steady: bool = False  # headings, lists and announcements read evenly
    speaker: str | None = None  # the character a dialogue tag names
    parts: tuple[Part, ...] = ()  # quoted and unquoted pieces, when the sentence mixes them

    dialogue: bool = False  # includes fully quoted questions and exclamations
    suggestion: str | None = None  # a candidate to review, never used as an assigned voice


@dataclass(frozen=True, slots=True)
class Sentence:
    index: int
    paragraph: int
    kind: str  # heading or paragraph
    text: str


def _split(text: str, open_at_start: bool) -> tuple[list[Part], bool]:
    """The sentence's quoted and unquoted parts, and whether a quotation is still open at its end."""
    parts: list[Part] = []
    quoted = open_at_start
    current = ""
    for char in text:
        is_open, is_close = char in OPEN_QUOTES, char in CLOSE_QUOTES
        if (is_open and not quoted) or (is_close and quoted):
            if current.strip():
                parts.append(Part(current.strip(), quoted))
            current = ""
            quoted = not quoted
            continue
        current += char
    if current.strip():
        parts.append(Part(current.strip(), quoted))
    return parts, quoted


def _end(text: str) -> str:
    return text.rstrip(_CLOSERS)[-1:]


def _tag(parts: Sequence[Part], position: int, after: re.Pattern[str], before: re.Pattern[str]) -> re.Match[str] | None:
    """A dialogue tag in the unquoted part at ``position``: after the quote before it, else before the next."""
    text = parts[position].text
    if position > 0 and parts[position - 1].quoted and (match := after.search(text)):
        return match
    if position + 1 < len(parts) and parts[position + 1].quoted:
        return before.search(text)
    return None


def _named(tag: re.Match[str]) -> tuple[str | None, str]:
    """The character a dialogue tag names (never a pronoun or a common word) and its speech verb."""
    leading_name, trailing_verb, leading_verb, trailing_name = tag.groups()
    name = leading_name or trailing_name
    verb = trailing_verb or leading_verb
    return _character_name(name), verb


def _character_name(name: str) -> str | None:
    return None if name.split(maxsplit=1)[0].casefold() in _NOT_NAMES else name


def _speaker(parts: Sequence[Part], after: re.Pattern[str], before: re.Pattern[str]) -> tuple[str | None, str | None]:
    """The name and speech verb of a dialogue tag next to the quoted speech, if there is one."""
    for position, part in enumerate(parts):
        tag = None if part.quoted else _tag(parts, position, after, before)
        if tag:
            return _named(tag)
    return None, None


def _style(text: str, parts: Sequence[Part], verb: str | None) -> str:
    spoken = " ".join(part.text for part in parts if part.quoted) or text
    if verb in _QUIET_VERBS:
        return CALM
    if verb in _ASK_VERBS or _end(spoken) == "?":
        return QUESTION
    if verb in _LOUD_VERBS or _end(spoken) == "!":
        return LIVELY
    if len(spoken.split()) <= 3 and _INTERJECTION.match(spoken):
        return LIVELY
    if text.startswith("(") and text.rstrip(" .!?").endswith(")"):
        return CALM  # an aside
    return DIALOGUE if any(part.quoted for part in parts) else NARRATION


def _attach_trailing_tag(
    index: int, parts: Sequence[Part], text: str, lines: dict[int, Line], after: re.Pattern[str]
) -> None:
    """Apply a tag split into the next segment, keeping that segment in the narrator's voice."""
    if lines[index].speaker is not None:
        return  # the quote already has a tag
    tag = after.search(text)
    if tag and not text[tag.end() :].strip(" .!?…"):
        name, verb = _named(tag)
        lines[index] = replace(lines[index], style=_style("", parts, verb), speaker=name)


def _action_name(text: str) -> str | None:
    match = _ACTION.fullmatch(text)
    if match is None:
        return None
    name, verb = match.groups()
    if verb in _ACTION_IRREGULAR or verb.endswith(("ed", "s")):
        return _character_name(name)
    return None


def _suggestion(parts: Sequence[Part], preceding: str) -> str | None:
    """Offer an adjoining action's named subject only when the available clues agree."""
    context = [preceding, *(part.text for part in parts if not part.quoted)]
    names = {name for text in context if (name := _action_name(text)) is not None}
    return next(iter(names)) if len(names) == 1 else None


def _line(text: str, parts: list[Part], after: re.Pattern[str], before: re.Pattern[str], preceding: str) -> Line:
    dialogue = any(part.quoted for part in parts)
    name, verb = _speaker(parts, after, before)
    mixed = dialogue and any(not part.quoted for part in parts)
    steady = bool(_LIST_ITEM.match(text) or _ANNOUNCEMENT.match(text) or (text.isupper() and len(text) > 8))
    return Line(
        _style(text, parts, verb),
        steady=steady,
        speaker=name,
        parts=tuple(parts) if mixed else (),
        dialogue=dialogue,
        suggestion=_suggestion(parts, preceding) if dialogue and name is None else None,
    )


def analyse(sentences: Sequence[Sentence], custom_tags: tuple[str, ...] = ()) -> dict[int, Line]:
    """How every sentence of a document should be read, in context."""
    lines: dict[int, Line] = {}
    after, before = _tags(custom_tags)
    quote_open = False
    preceding = ""
    paragraph = None
    previous_quote: tuple[int, list[Part]] | None = None
    for sentence in sentences:
        if sentence.paragraph != paragraph:
            quote_open, paragraph = False, sentence.paragraph  # a quotation never runs over a paragraph break here
            previous_quote = None
            preceding = ""
        text = " ".join(sentence.text.split())
        if sentence.kind == "heading":
            lines[sentence.index] = Line(NARRATION, steady=True)
            previous_quote = None
            preceding = ""
            continue
        parts, quote_open = _split(text, quote_open)
        line = _line(text, parts, after, before, preceding)
        if previous_quote is not None and not line.dialogue:
            index, quoted_parts = previous_quote
            _attach_trailing_tag(index, quoted_parts, text, lines, after)
        previous_quote = (
            (sentence.index, parts) if line.dialogue and not quote_open and _QUOTE_END.search(text) else None
        )
        lines[sentence.index] = line
        preceding = "" if line.dialogue else text
    return _carry_speakers(sentences, lines)


def _carry_speakers(sentences: Sequence[Sentence], lines: dict[int, Line]) -> dict[int, Line]:
    """A quotation that runs over several sentences belongs to the speaker its tag names."""
    by_paragraph: dict[int, list[int]] = {}
    for sentence in sentences:
        by_paragraph.setdefault(sentence.paragraph, []).append(sentence.index)
    for indexes in by_paragraph.values():
        named = [lines[i].speaker for i in indexes if lines[i].speaker]
        if len(set(named)) != 1:
            continue  # no speaker, or several: leave each sentence as tagged
        for i in indexes:
            line = lines[i]
            # For standalone questions and exclamations, require a tag next to the quote.
            if not line.speaker and (line.parts or line.style == DIALOGUE):
                lines[i] = replace(line, speaker=named[0])
    return lines


def characters(lines: dict[int, Line]) -> list[tuple[str, int]]:
    """The speakers dialogue tags name, with how many sentences each speaks, most first."""
    counts = Counter(line.speaker for line in lines.values() if line.speaker)
    return counts.most_common()
