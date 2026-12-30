# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Carry the exact sounds chosen for a word (IPA) through speech text to a voice that reads phonemes.

Scope: The notation: a stand-in word that text rules and eSpeak read normally, followed by the sounds between
two code points that never occur in text. Taking the sounds out again as a voice of that language is given
them: stress before the vowel, its own form of a sound, and an ending such as the "s" in "Dhov's".
Does NOT belong: Reading or checking what a person typed (``pronunciation/sounds.py``), or text to phonemes
(``espeak.py``).
"""

from __future__ import annotations

import re

# Unicode reserves these for a program's own use and never assigns them to a character.
_START, _END, _SPACE = "\ufdd0", "\ufdd1", "\ufdd2"
_REMOVE = dict.fromkeys(map(ord, (_START, _END, _SPACE)))
_NOTE = re.compile(rf"(?P<word>\w+){_START}(?P<ipa>[^{_END}]*){_END}(?P<ending>'(?:s|ll|d|ve|re)\b)?")
_NOT_A_WORD = re.compile(r"[\W_]+")

STRESS = "ˈˌ"
VOWELS = "iyɨɯuɪʊeøɤoəɛœɜʌɔæɐaɑɒɚᵻ"
_WEAK = "əɐɚᵻ"
_ENDINGS = {"'ll": "əl", "'d": "d", "'ve": "əv", "'re": "ɚ"}


def plain(text: str) -> str:
    """``text`` without anything that could be mistaken for the notation."""
    return text.translate(_REMOVE)


def annotate(word: str, ipa: str, *, capital: bool = False) -> str:
    """``word``, to be said as ``ipa``. ``capital`` keeps rules that look for a name working ("Dr. Dhov")."""
    stand_in = _NOT_A_WORD.sub("", word) or "it"
    if capital:
        stand_in = stand_in[0].upper() + stand_in[1:]
    return f"{stand_in}{_START}{ipa.replace(' ', _SPACE)}{_END}"


def _stressed(word: str) -> str:
    """Voices read a stress mark directly before the vowel; dictionaries write it before the syllable."""
    result, waiting = "", ""
    for letter in word:
        if letter in STRESS:
            waiting = letter
            continue
        if waiting and letter in VOWELS:
            result, waiting = result + waiting, ""
        result += letter
    if any(mark in result for mark in STRESS):
        return result
    vowels = [place for place, letter in enumerate(result) if letter in VOWELS]
    strong = next((place for place in vowels if result[place] not in _WEAK), vowels[0] if vowels else 0)
    return f"{result[:strong]}ˈ{result[strong:]}" if vowels else result


def for_voice(ipa: str, language: str) -> str:
    """``ipa`` the way eSpeak would write it for ``language``, which is what the voices were trained on."""
    if language.startswith("en"):
        ipa = ipa.replace("r", "ɹ").replace("əʊ", "oʊ")
    spoken = " ".join(_stressed(word) for word in ipa.split())
    return spoken.replace("oʊ", "əʊ").replace("ɚ", "ə") if language == "en-gb" else spoken


def _ending(ending: str | None, ipa: str, language: str) -> str:
    if not ending or not language.startswith("en"):
        return ""
    if ending != "'s":
        return _ENDINGS[ending]
    last = ipa.rstrip("ːʰ")[-1:]
    if last in "szʃʒ":
        return "ᵻz"
    return "s" if last in "ptkfθ" else "z"


def take_out(text: str, language: str) -> tuple[str, list[str]]:
    """The text with each stand-in word between ``START`` and ``END``, and the sounds that replace each one."""
    found: list[str] = []

    def keep(match: re.Match[str]) -> str:
        ipa = for_voice(match["ipa"].replace(_SPACE, " "), language)
        found.append(ipa + _ending(match["ending"], ipa, language))
        return f"{_START}{match['word']}{_END}"

    return _NOTE.sub(keep, text), found


def put_back(phonemes: str, sounds: list[str]) -> str:
    """``phonemes`` with what was read between the marks replaced by each word's own sounds."""
    remaining = iter(sounds)
    return re.sub(f"{_START}[^{_END}]*{_END}", lambda _match: next(remaining), phonemes)


MARKS = _START + _END  # what ``espeak.py`` treats like quotes: kept in place, and words still link across them
