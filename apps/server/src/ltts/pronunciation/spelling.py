# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Spell a word's exact sounds, for cloned and designed voices, which read letters instead of sounds.

Scope: English spellings for each sound, combined into whole-word candidates, most word-like first. eSpeak
reads each candidate back, and only those it says with the right sounds are offered, followed by the
sounds written out syllable by syllable ("NYOH-kee"). A cloned voice still reads a spelling its own way, so
several are offered for someone to hear and choose from.
Does NOT belong: Reading IPA (``sounds.py``) or rendering a candidate (``preview.py``).
"""

from __future__ import annotations

from functools import lru_cache
from itertools import islice, product

from ltts.pronunciation.sounds import SoundPart, onset, parts, sounds_of, spelled

MAX_SPELLINGS = 5
_MOST_TRIED = 400
_MOST_RANKED = 4000

# Each vowel's spellings, the most word-like first: as the word's last sound, before its final consonants, and
# anywhere earlier. "*" stands for those consonants: "oa*e" with "v" is "oave".
_VOWELS = {
    "iː": (("ee", "y", "ie", "ey"), ("ee", "ea", "e*e"), ("ee", "ea", "e", "i")),
    "ɪ": (("ih",), ("i", "y"), ("i", "y", "ih")),
    "eɪ": (("ay", "ey", "eigh"), ("a*e", "ai", "ay*e"), ("a", "ay", "ai")),
    "ɛ": (("eh",), ("e", "ea", "eh"), ("e", "eh")),
    "æ": (("a",), ("a", "aa"), ("a", "aa")),
    "ɑː": (("ah", "a", "aa"), ("o", "ah", "a"), ("o", "ah", "a", "aa")),
    "ɔː": (("aw",), ("aw", "au", "o"), ("aw", "au", "o")),
    "oʊ": (("o", "oe", "oh", "ow"), ("oa*e", "o*e", "oe", "oh", "oa"), ("o", "oa", "oh", "ow")),
    "ʊ": (("oo",), ("oo", "u"), ("oo", "u")),
    "uː": (("oo", "ue", "ew"), ("oo", "u*e", "oo*e"), ("oo", "u")),
    "ʌ": (("uh",), ("u", "uh", "o"), ("u", "uh", "o")),
    "ɜː": (("er", "ur", "ir"), ("ur", "ir", "er"), ("ur", "er", "ir")),
    "aɪ": (("y", "ye", "igh", "ie"), ("i*e", "igh", "y*e", "ie"), ("i", "y", "igh", "eye")),
    "aʊ": (("ow",), ("ow", "ou"), ("ow", "ou")),
    "ɔɪ": (("oy",), ("oi", "oy"), ("oi", "oy")),
    "ə": (("a", "uh"), ("e", "a", "u", "i", "o"), ("a", "e", "u", "o", "uh")),
    "ɚ": (("er", "or"), ("er",), ("er",)),
}  # fmt: skip
# The same vowels when a word is written out by syllable, and before a consonant in the same syllable.
_SYLLABLES = {
    "iː": "ee", "ɪ": "ih", "eɪ": "ay", "ɛ": "eh", "æ": "a", "ɑː": "ah", "ɔː": "aw", "oʊ": "oh", "ʊ": "oo", "uː": "oo",
    "ʌ": "uh", "ɜː": "er", "aɪ": "y", "aʊ": "ow", "ɔɪ": "oy", "ə": "uh", "ɚ": "er",
}  # fmt: skip
_CLOSED = {"ɪ": "i", "ɛ": "e", "ʌ": "u", "aɪ": "igh"}
_SAME = str.maketrans({"ˈ": None, "ˌ": None, "ː": None, "ᵻ": "ɪ", "ɐ": "ə", "ɾ": "t", "r": "ɹ", "ɒ": "ɑ"})


def _alike(sounds: str) -> str:
    """Sounds as compared: without stress and length, which spelling can't show."""
    return "".join(part.ipa for part in parts(sounds)).translate(_SAME)


def _choices(word: list[SoundPart]) -> list[tuple[str, ...]]:
    last = max((place for place, part in enumerate(word) if part.vowel), default=0)
    choices: list[tuple[str, ...]] = []
    for place, part in enumerate(word):
        if not part.vowel:
            choices.append((spelled(part.ipa),))
            continue
        at_the_end, before_the_end, earlier = _VOWELS.get(part.ipa, ((), (), ()))
        if place < last:
            choices.append(earlier)
        else:
            choices.append(at_the_end if place == len(word) - 1 else before_the_end)
    return choices


def _written(pieces: tuple[str, ...]) -> str:
    before, star, after = "".join(pieces).partition("*")
    if not star:
        return before
    return f"{before}{'c' if after[1:] == 's' else after[1:]}{after[0]}"  # the "e" goes behind the consonants


def _candidates(word: list[SoundPart]) -> list[str]:
    options = product(*(enumerate(spellings) for spellings in _choices(word)))
    ranked = sorted(islice(options, _MOST_RANKED), key=lambda option: sum(rank for rank, _ in option))
    return [_written(tuple(piece for _, piece in option)) for option in ranked[:_MOST_TRIED]]


def _by_syllable(word: list[SoundPart]) -> str:
    """The word written out by syllable, the stressed one in capitals: "NYOH-kee"."""
    syllables: list[tuple[str, bool]] = []
    opening = ""
    for place, part in enumerate(word):
        if not part.vowel:
            if not syllables:
                opening = part.ipa
            continue
        following = word[place + 1].ipa if place + 1 < len(word) and not word[place + 1].vowel else ""
        kept = following[: onset(following)] if place + 2 < len(word) else following
        vowel = (_CLOSED if kept else {}).get(part.ipa) or _SYLLABLES.get(part.ipa, part.ipa)
        if part.ipa == "aɪ" and not opening:
            vowel = "eye"
        syllables.append((spelled(opening) + vowel + spelled(kept), part.stress == "ˈ"))
        opening = following[len(kept) :]
    if len(syllables) < 2:
        return syllables[0][0] if syllables else spelled(opening)
    return "-".join(text.upper() if stressed else text for text, stressed in syllables)


def _word(ipa: str) -> list[str]:
    word, wanted = parts(ipa), _alike(ipa)
    found = list[str]()
    for candidate in _candidates(word):
        if candidate not in found and _alike(sounds_of(candidate)) == wanted:
            found.append(candidate)
            if len(found) == MAX_SPELLINGS - 1:
                break
    written_out = _by_syllable(word)
    return found if written_out in found or not written_out.replace("-", "").isascii() else [*found, written_out]


@lru_cache(maxsize=256)
def spellings(ipa: str) -> tuple[str, ...]:
    """Up to ``MAX_SPELLINGS`` spellings of ``ipa``; none for sounds that English letters can't show."""
    words = [_word(word) for word in ipa.split()]
    if not all(words):
        return ()
    longest = max(len(found) for found in words)
    filled = (found + [found[0]] * (longest - len(found)) for found in words)
    return tuple(" ".join(option) for option in zip(*filled, strict=True))
