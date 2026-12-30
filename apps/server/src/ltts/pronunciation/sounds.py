# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Read the sounds of a word: typed as IPA, or heard in a spelling, and taken apart to be changed.

Scope: Tidying IPA as dictionaries and people write it ("/ˈdəʊv/", "[doʊv]", tie bars, look-alike letters),
refusing a symbol the voices don't know, the parts of a word (its vowels with the stress each carries, and
the consonants between them), the English vowels someone can choose from, named by a word that has them, and
the reading of a plain spelling to start from.
Does NOT belong: Spellings that produce the sounds (``spelling.py``) or saying them (``engines/exact_sounds.py``).
"""

from __future__ import annotations

import re
import unicodedata

from pydantic import Field

from ltts.common import ApiModel
from ltts.engines.espeak import phonemes
from ltts.engines.exact_sounds import STRESS, VOWELS
from ltts.errors import AppError

MAX_IPA_CHARS = 100

# Vowels an English reader can choose, with a word that has each one.
ENGLISH_VOWELS = (
    ("iː", "ee", "see"), ("ɪ", "i", "sit"), ("eɪ", "ay", "day"), ("ɛ", "e", "bed"), ("æ", "a", "cat"),
    ("ɑː", "ah", "father"), ("ɔː", "aw", "law"), ("oʊ", "oh", "go"), ("ʊ", "oo", "book"), ("uː", "oo", "moon"),
    ("ʌ", "uh", "cup"), ("ɜː", "er", "bird"), ("aɪ", "eye", "my"), ("aʊ", "ow", "now"), ("ɔɪ", "oy", "boy"),
    ("ə", "a", "about"), ("ɚ", "er", "butter"),
)  # fmt: skip
_NAMES = {vowel: spelling for vowel, spelling, _ in ENGLISH_VOWELS}
_SAME = {"i": "iː", "u": "uː", "ɑ": "ɑː", "ɒ": "ɑː", "ɔ": "ɔː", "o": "oʊ", "oː": "oʊ", "əʊ": "oʊ", "e": "ɛ",
         "ɜ": "ɜː", "ᵻ": "ɪ", "ɐ": "ə"}  # fmt: skip

_LOOK_ALIKES = str.maketrans(
    {"'": "ˈ", "’": "ˈ", "`": "ˈ", "´": "ˈ", ",": "ˌ", ":": "ː", "g": "ɡ", "ɫ": "l", "ʍ": "w", "ʧ": "tʃ", "ʤ": "dʒ",
     "ɝ": "ɜːɹ", "ʉ": "u", "ʏ": "y", "ɘ": "ə", "ɵ": "ə", "ɞ": "ɜ", "ɶ": "œ",
     ".": None, "-": None, "‿": None, "\u0361": None, "\u035c": None}
)  # fmt: skip
_LETTERS = "bcdfhjklmnpqrstvwxzβɕçðɟɡɥʝɰŋɳɲɴɸθɹɾɻʁɽʂʃʈʋɣχʎʒʔʣʥʦʨʰʲ"
_NASAL, _SYLLABIC = "\u0303", "\u0329"
_KNOWN = frozenset(f"{_LETTERS}{VOWELS}{STRESS}ː{_NASAL} ")
_WRAPPED = re.compile(r"/(?P<slashes>[^/]+)/|\[(?P<brackets>[^\[\]]+)\]")
# American eSpeak writes the "r" after these vowels only when another vowel follows it.
_COLOURED = re.compile(rf"(?:(ɜː?)|ə)[ɹr](?![{VOWELS}{STRESS}])")
_VOWEL = re.compile(rf"(?:eɪ|oʊ|əʊ|aɪ|aʊ|ɔɪ|[{VOWELS}])[ː{_NASAL}]*")


_CONSONANTS = {
    "tʃ": "ch", "dʒ": "j", "ʃ": "sh", "ʒ": "zh", "θ": "th", "ð": "th", "ŋ": "ng", "ɡ": "g", "ɹ": "r", "ɾ": "t",
    "j": "y", "x": "kh", "kw": "qu",
}  # fmt: skip
_CONSONANT = re.compile("|".join(sorted(_CONSONANTS, key=len, reverse=True)) + "|.")


# Consonants that can start an English syllable together ("nyoh", "stray"); others are shared between two.
_ONSET = re.compile(r"(?:s?[ptkfm][lɹjw]?|[bdɡvθʃh][lɹjw]?|[nlzʒðɹjw]j?|s[lnw]?|tʃ|dʒ|[^ŋ])?$")


def onset(consonants: str) -> int:
    """Where the next syllable starts in the consonants between two vowels."""
    found = _ONSET.search(consonants)
    return found.start() if found else len(consonants)


def spelled(consonants: str) -> str:
    """Consonants in the letters an English reader expects ("ʃ" is "sh")."""
    return _CONSONANT.sub(lambda match: _CONSONANTS.get(match[0], match[0]), consonants)


class SoundPart(ApiModel):
    """One vowel, with the stress it carries, or the consonants up to the next vowel or word."""

    ipa: str
    vowel: bool
    spelling: str
    stress: str = Field(default="", description="ˈ main stress, ˌ lighter stress, or nothing")


class VowelChoice(ApiModel):
    ipa: str
    spelling: str
    example: str


def as_ipa(text: str) -> str | None:
    """The IPA in "/doʊv/" or "[doʊv]", or None for text that isn't written that way."""
    match = _WRAPPED.fullmatch(text.strip())
    return (match["slashes"] or match["brackets"]) if match else None


def read_ipa(value: str) -> str:
    """IPA as typed or copied from a dictionary, in the symbols the voices know."""
    ipa = unicodedata.normalize("NFD", (as_ipa(value) or value).strip()).translate(_LOOK_ALIKES)
    ipa = re.sub(rf"(\w){_SYLLABIC}", r"ə\1", ipa)
    ipa = _COLOURED.sub(lambda match: "ɜː" if match[1] else "ɚ", ipa.replace("c\u0327", "\u00e7"))
    ipa = " ".join(ipa.split())
    unknown = next((letter for letter in ipa if letter not in _KNOWN), None)
    if unknown:
        raise AppError(
            f"“{unknown}” isn't a sound the voices know. Use IPA symbols, such as /doʊv/.", code="unknown_sound"
        )
    if not any(letter.isalpha() and letter not in STRESS + "ː" for letter in ipa):
        raise AppError("Type the sounds in IPA, such as /doʊv/.", code="unknown_sound")
    return ipa


def sounds_of(spelling: str) -> str:
    """How an American English voice reads a spelling, as somewhere to start."""
    read = "".join(letter for letter in unicodedata.normalize("NFD", phonemes(spelling, "en-us")) if letter in _KNOWN)
    return " ".join(read.split())


def as_dictionary(word: list[SoundPart]) -> str:
    """The word as a dictionary writes it: stress before the syllable, and none for a single vowel."""
    result, opening = "", 0  # where the current syllable starts in ``result``
    several = sum(part.vowel for part in word) > 1
    for place, part in enumerate(word):
        if part.vowel:
            mark = part.stress if several else ""
            result = f"{result[:opening]}{mark}{result[opening:]}{part.ipa}"
            opening = len(result)
        elif place and word[place - 1].vowel:
            opening, result = len(result) + onset(part.ipa), result + part.ipa
        else:
            opening, result = len(result), result + part.ipa
    return result


def parts(ipa: str) -> list[SoundPart]:
    """The word taken apart so each vowel can be changed; joining every stress and sound gives it back."""
    found: list[SoundPart] = []
    stress, consonants, position = "", "", 0

    def finish() -> None:
        found.extend(
            SoundPart(ipa=run, vowel=False, spelling=spelled(run)) for run in re.split("( )", consonants) if run
        )

    while position < len(ipa):
        if ipa[position] in STRESS:
            stress, position = ipa[position], position + 1
        elif vowel := _VOWEL.match(ipa, position):
            finish()
            sound = _SAME.get(vowel[0], vowel[0])
            found.append(SoundPart(ipa=sound, vowel=True, spelling=_NAMES.get(sound, sound), stress=stress))
            stress, consonants, position = "", "", vowel.end()
        else:
            consonants, position = consonants + ipa[position], position + 1
    finish()
    return found
