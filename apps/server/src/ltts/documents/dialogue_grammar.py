# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Recognize English speech tags around quotations without a language model.

Scope: Speech lemmas, regular and irregular inflections, custom phrases, attribution grammar,
and exact author-defined names. Does NOT belong: Quotation scanning, contextual inference or audio.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Mapping
from dataclasses import dataclass

NARRATION, QUESTION, LIVELY, DIALOGUE, CALM = "narration", "question", "lively", "dialogue", "calm"

_SPEECH_LEMMAS = {
    CALM: (
        "whisper murmur mutter breathe sigh mumble hiss sob weep chuckle plead beg rasp croon purr "
        "coo hum groan moan wheeze whimper stammer stutter quaver muse"
    ),
    LIVELY: (
        "shout yell scream cry exclaim snap roar bellow laugh shriek call command growl snarl bark gasp "
        "boom thunder bawl holler screech yowl cheer whoop"
    ),
    QUESTION: "ask wonder inquire enquire demand query question request probe",
    DIALOGUE: (
        "say reply answer add tell continue explain agree begin insist offer admit remark repeat warn promise "
        "joke tease suggest declare state observe note respond report announce assert assure confirm concede "
        "confess acknowledge disagree object correct remind interject interrupt retort blurt protest caution "
        "vow threaten insult taunt scold inform divulge reveal recite intone pronounce utter articulate echo "
        "conclude grumble grunt sing read speak confide clarify communicate comment mention interpose "
        "urge quip reason emphasize apologize relate speculate reassure contradict address "
        "go cut chime pipe point shoot let"
    ),
}
_IRREGULAR = {
    "begin": ("begins", "began", "beginning"),
    "cut": ("cuts", "cut", "cutting"),
    "go": ("goes", "went", "going"),
    "let": ("lets", "let", "letting"),
    "read": ("reads", "read", "reading"),
    "say": ("says", "said", "saying"),
    "shoot": ("shoots", "shot", "shooting"),
    "sing": ("sings", "sang", "singing"),
    "speak": ("speaks", "spoke", "speaking"),
    "tell": ("tells", "told", "telling"),
    "weep": ("weeps", "wept", "weeping"),
}
_DOUBLED = frozenset({"admit", "beg", "hum", "quip", "snap", "sob"})
_PARTICLES = {
    "call": ("out",),
    "chime": ("in",),
    "cry": ("out",),
    "cut": ("in",),
    "go": ("on",),
    "let": ("slip",),
    "pipe": ("up",),
    "point": ("out",),
    "shoot": ("back",),
    "speak": ("up",),
}
_PARTICLE_ONLY = frozenset({"chime", "cut", "go", "let", "pipe", "point", "shoot"})
_PRONOUNS = frozenset({"he", "she", "they", "it", "i", "we", "you"})
_UNNAMED = _PRONOUNS | {
    "a", "an", "the", "her", "his", "their", "then", "and", "but", "so", "someone", "somebody",
    "everyone", "nobody", "this", "that", "those", "these",
}  # fmt: skip
_CONNECTORS = frozenset({"al", "bin", "da", "de", "del", "der", "do", "du", "la", "of", "the", "van", "von"})
_ADVERBS = frozenset({"again", "aloud", "back", "ever", "even", "just", "never", "still", "then", "well"})
_AUXILIARIES = frozenset({"am", "are", "is", "was", "were", "been"})
_WORD = r"[^\W\d_]+(?:['’-][^\W\d_]+)*"
_MAX_TAG_WORDS = 16
_MAX_NAME_WORDS = 9
_EDGE = " \t\r\n,.:;!?…—–"


@dataclass(frozen=True, slots=True)
class SpeechTag:
    speaker: str | None
    style: str
    pronoun: str | None = None


@dataclass(frozen=True, slots=True)
class Verb:
    style: str
    progressive: bool = False


def alias_key(name: str) -> str:
    normalized = " ".join(name.split()).casefold().replace("’", "'")
    return unicodedata.normalize("NFC", normalized)


def _forms(lemma: str) -> tuple[str, str, str]:
    irregular = _IRREGULAR.get(lemma)
    if irregular is not None:
        return irregular
    if lemma.endswith("y") and len(lemma) > 1 and lemma[-2] not in "aeiou":
        return lemma[:-1] + "ies", lemma[:-1] + "ied", lemma + "ing"
    third = lemma + ("es" if lemma.endswith(("s", "x", "z", "ch", "sh")) else "s")
    if lemma.endswith("e"):
        stem = lemma if lemma.endswith(("ee", "ye", "oe")) else lemma[:-1]
        return third, lemma + "d", stem + "ing"
    stem = lemma + lemma[-1] if lemma in _DOUBLED else lemma
    return third, stem + "ed", stem + "ing"


def _word_forms(lemma: str) -> dict[str, bool]:
    present, past, progressive = _forms(lemma)
    return {lemma: False, present: False, past: False, progressive: True}


def _candidate_lemmas(word: str) -> set[str]:
    """Keep only roots that can actually produce the saved form."""
    endings = (("ies", "y"), ("ied", "y"), ("es", ""), ("s", ""), ("ed", "e"),
               ("ed", ""), ("ing", ""), ("ing", "e"))  # fmt: skip
    shortened = {word[: -len(ending)] + base for ending, base in endings if word.endswith(ending)}
    roots = {root for root in shortened if root and word in _word_forms(root)}
    roots.update(lemma for lemma in _IRREGULAR if word in _word_forms(lemma))
    return roots or {word}


def _builtin_tags() -> dict[tuple[str, ...], Verb]:
    result: dict[tuple[str, ...], Verb] = {}
    for tone, lemmas in _SPEECH_LEMMAS.items():
        for lemma in lemmas.split():
            for word, progressive in _word_forms(lemma).items():
                if lemma not in _PARTICLE_ONLY:
                    result[(word,)] = Verb(tone, progressive)
                for particle in _PARTICLES.get(lemma, ()):
                    result[(word, particle)] = Verb(tone, progressive)
    return result


def _is_modifier(word: str) -> bool:
    return word in _ADVERBS or (word.endswith("ly") and len(word) > 3)


def lexicon(tags: tuple[str, ...]) -> dict[tuple[str, ...], Verb]:
    result = _builtin_tags()
    for tag in tags:
        words = tuple(alias_key(tag).split())
        position = next((i for i, word in enumerate(words) if not _is_modifier(word)), None)
        if position is None:
            continue
        for lemma in _candidate_lemmas(words[position]):
            for word, progressive in _word_forms(lemma).items():
                key = (*words[:position], word, *words[position + 1 :])
                result.setdefault(key, Verb(DIALOGUE, progressive))
    return result


def _subject(words: tuple[str, ...], aliases: Mapping[str, str]) -> tuple[str | None, str | None] | None:
    phrase = alias_key(" ".join(words))
    if phrase in _PRONOUNS:
        return None, phrase
    if phrase in aliases:
        return aliases[phrase], None
    start = 1 if words[0].casefold() == "the" else 0
    name = words[start:]
    if not name or name[0].casefold() in _UNNAMED or not name[0][0].isupper() or not name[-1][0].isupper():
        return None
    candidate = " ".join(name)
    if len(candidate) > 60 or any(not word[0].isupper() and word.casefold() not in _CONNECTORS for word in name):
        return None
    return aliases.get(alias_key(candidate), candidate), None


def _skip_modifiers(words: tuple[str, ...], start: int) -> int:
    while start < len(words) and _is_modifier(words[start]):
        start += 1
    return start


def _phrase_style(words: tuple[str, ...], tags: Mapping[tuple[str, ...], Verb]) -> str | None:
    start = _skip_modifiers(words, 0)
    has_aux = start < len(words) and words[start] in _AUXILIARIES
    if has_aux:
        start = _skip_modifiers(words, start + 1)
    # Try a stored custom phrase even when its first word is also a common modifier.
    for index in dict.fromkeys((start, 0)):
        for end in range(min(index + 3, len(words)), index, -1):
            verb = tags.get(words[index:end])
            if verb is not None and verb.progressive == has_aux and all(_is_modifier(w) for w in words[end:]):
                return verb.style
    return None


def _tag_words(text: str, *, leading: bool) -> tuple[str, ...]:
    words = tuple(unicodedata.normalize("NFC", text).strip(_EDGE).split())
    if leading and words and words[0].casefold() in ("and", "but"):
        words = words[1:]
    if not 2 <= len(words) <= _MAX_TAG_WORDS or any(re.fullmatch(_WORD, word) is None for word in words):
        return ()
    return words


_ASIDE_BREAK = re.compile(r"[,;(]")
_ADDRESSEE = re.compile(
    r"\s+to\s+(?:me|him|her|them|us|you|itself|himself|herself|themselves|"
    r"(?:my|his|her|their|the) [^\W\d_]+)\s*[,.!?;:]*$",
    re.IGNORECASE,
)


def speech_tag(
    segment: str, tags: Mapping[tuple[str, ...], Verb], aliases: Mapping[str, str], *, leading: bool
) -> SpeechTag | None:
    """Match a complete tag, including common indirect objects and trailing asides."""
    core = _ADDRESSEE.sub("", segment)
    if result := _complete_tag(core, tags, aliases, leading=leading):
        return result
    if leading:
        return None
    # After a closed quote a complete tag can be followed by an appositive or action.
    # Requiring the full prefix to match avoids treating an object as the speaker.
    prefix = _ASIDE_BREAK.split(core, maxsplit=1)
    return _complete_tag(prefix[0], tags, aliases, leading=False) if len(prefix) > 1 else None


def _complete_tag(
    segment: str, tags: Mapping[tuple[str, ...], Verb], aliases: Mapping[str, str], *, leading: bool
) -> SpeechTag | None:
    """Match the whole adjacent clause so a verb modifying an object stays with the narration."""
    words = _tag_words(segment, leading=leading)
    lower = tuple(word.casefold().replace("’", "'") for word in words)
    for length in range(1, min(len(words), _MAX_NAME_WORDS + 1)):
        if result := _candidate(words[:length], lower[length:], tags, aliases):
            return result
        if result := _candidate(words[-length:], lower[:-length], tags, aliases):
            return result
    return _inverted_with_modifiers(words, lower, tags, aliases)


def _inverted_with_modifiers(
    words: tuple[str, ...],
    lower: tuple[str, ...],
    tags: Mapping[tuple[str, ...], Verb],
    aliases: Mapping[str, str],
) -> SpeechTag | None:
    end = len(lower)
    while end and _is_modifier(lower[end - 1]):
        end -= 1
    if end == len(words):
        return None
    for length in range(1, min(end, _MAX_NAME_WORDS + 1)):
        phrase = (*lower[: end - length], *lower[end:])
        if result := _candidate(words[end - length : end], phrase, tags, aliases):
            return result
    return None


def _candidate(
    subject: tuple[str, ...], phrase: tuple[str, ...], tags: Mapping[tuple[str, ...], Verb], aliases: Mapping[str, str]
) -> SpeechTag | None:
    named = _subject(subject, aliases)
    if named is None or not (style := _phrase_style(phrase, tags)):
        return None
    return SpeechTag(named[0], style, named[1])


def action_subject(text: str, aliases: Mapping[str, str]) -> str | None:
    """A candidate from an adjacent action is evidence to review, never a confirmed speaker."""
    words = tuple(unicodedata.normalize("NFC", text).strip(_EDGE).split())
    for length in range(min(len(words) - 1, _MAX_NAME_WORDS), 0, -1):
        named = _subject(words[:length], aliases)
        verb = words[length].casefold()
        if named and named[0] and _action_word(verb):
            return named[0]
    return None


def _action_word(verb: str) -> bool:
    return bool(re.fullmatch(_WORD, verb)) and (
        verb in {"stood", "sat", "rose", "met", "held", "took", "put", "ran", "shook", "lean", "look"}
        or verb.endswith(("ed", "s"))
    )


_REFLEXIVE_ACTIONS = {
    "clench": "fists", "cross": "arms", "fold": "arms", "lift": "chin", "lower": "gaze",
    "narrow": "eyes", "raise": "hand", "shake": "head", "shrug": "shoulders",
}  # fmt: skip
_ACTION_VERBS = (
    "adjust approach blink close draw face flinch glance grip hold lean look move nod open pace "
    "reach sit smile stand step study turn walk"
)
_ACTION_IRREGULAR = {
    "draw": "drew", "grip": "gripped", "hold": "held", "nod": "nodded", "shake": "shook",
    "sit": "sat", "stand": "stood", "step": "stepped",
}  # fmt: skip
_ACTIONS = {
    form: lemma
    for lemma in (*_ACTION_VERBS.split(), *_REFLEXIVE_ACTIONS)
    for form in (*_forms(lemma)[:2], _ACTION_IRREGULAR.get(lemma, lemma))
}
_POSSESSIVE = {"his": "he", "her": "she", "their": "they"}
# Collapse whitespace once so the conjunction search needs only fixed-width separators.
_ACTION_CLAUSE = re.compile(r"[,;] ?| (?:and|but|while|as|then) ", re.IGNORECASE)


@dataclass(frozen=True, slots=True)
class ActionCue:
    speaker: str
    pronoun: str | None = None


def _action_cue(text: str, aliases: Mapping[str, str]) -> ActionCue | None:
    words = tuple(unicodedata.normalize("NFC", text).strip(_EDGE).split())
    for length in range(min(len(words) - 1, _MAX_NAME_WORDS), 0, -1):
        lemma = _ACTIONS.get(words[length].casefold())
        named = _subject(words[:length], aliases) if lemma else None
        if named is None or named[0] is None:
            continue
        direct = words[length + 1 : length + 3]
        reflexive = _REFLEXIVE_ACTIONS.get(lemma or "")
        if len(direct) == 2 and reflexive == direct[1].strip(_EDGE).casefold():
            return ActionCue(named[0], _POSSESSIVE.get(direct[0].casefold()))
        return ActionCue(named[0])
    return None


def action_beats(text: str, aliases: Mapping[str, str]) -> tuple[ActionCue, ...]:
    """Recognize a standalone action and check adjoining clauses for another named actor."""
    if not text.endswith((".", "!", "?", "…")):
        return ()
    clauses = _ACTION_CLAUSE.split(re.sub(r"\s+", " ", text))
    if (first := _action_cue(clauses[0], aliases)) is None:
        return ()
    return (first, *(cue for clause in clauses[1:] if (cue := _action_cue(clause, aliases)) is not None))
