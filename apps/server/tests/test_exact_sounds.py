# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify that exact sounds chosen for a word reach a voice that reads phonemes.

Scope: The word said as chosen inside an ordinary sentence, after the app's text rules, with its possessive
and other endings, in American and British English and another language; and text that can't imitate the notation.
Does NOT belong: Reading typed IPA and saving rules (test_pronunciation_sounds.py).
"""

from __future__ import annotations

import pytest

from ltts.documents.normalize import speech_text
from ltts.engines.espeak import phonemes
from ltts.engines.exact_sounds import annotate, for_voice, plain
from ltts.synthesis.english import english_speech


def say(sentence: str, ipa: str = "ˈdoʊv", language: str = "en-us", word: str = "doave") -> str:
    text = sentence.replace("DHOV", annotate(word, ipa, capital=True))
    return phonemes(english_speech(speech_text(text)), language)


@pytest.mark.parametrize(
    "sentence,spoken",
    [
        ("DHOV.", "dˈoʊv."),
        ("Then DHOV walked in.", "ðˈɛn dˈoʊv wˈɔːkt ˈɪn."),
        ("“DHOV,” she said. The DHOV again.", '"dˈoʊv," ʃiː sˈɛd. ðə dˈoʊv ɐɡˈɛn.'),
        ("I met DHOV—and left (with DHOV).", "aɪ mˈɛt dˈoʊv, ænd lˈɛft (wɪð dˈoʊv)."),
        # A title before a name is still read in full, and the endings follow the word's own last sound.
        ("Dr. DHOV’s house", "dˈɑːktɚ dˈoʊvz hˈaʊs"),
        ("DHOV'll go", "dˈoʊvəl ɡˈoʊ"),
        ("DHOV\nDHOV", "dˈoʊv dˈoʊv"),
    ],
)
def test_a_word_keeps_its_chosen_sounds_inside_a_sentence(sentence: str, spoken: str) -> None:
    assert say(sentence) == spoken


@pytest.mark.parametrize(
    "ipa,spoken", [("ˈɹuːθ", "ɹˈuːθs"), ("ˈɹoʊʃ", "ɹˈoʊʃᵻz"), ("ˈliːoʊ", "lˈiːoʊz"), ("ˈmɑː", "mˈɑːz")]
)
def test_a_possessive_follows_the_last_sound(ipa: str, spoken: str) -> None:
    assert say("DHOV's", ipa) == spoken


def test_sounds_are_written_as_each_voice_was_trained() -> None:
    assert for_voice("rəʊn", "en-us") == "ɹˈoʊn"
    assert for_voice("ˈroʊnɚ", "en-gb") == "ɹˈəʊnə"
    assert for_voice("dəʊv", "en-gb") == "dˈəʊv"  # the stress goes before the whole vowel, not inside it
    assert for_voice("əˈloʊn ðə ʃ", "en-us") == "əlˈoʊn ðˈə ʃ"  # a word without a vowel has nowhere for stress
    assert for_voice("ˈpero", "es") == "pˈero"  # a Spanish r stays a Spanish r
    assert say("DHOV's", "ˈpero", "es") == "pˈero"  # an English ending is only added in English


def test_a_phrase_and_a_spelling_without_letters_can_have_sounds() -> None:
    assert say("DHOV ran", "ˈdɑktɚ ˈdoʊv", word="doctor doave") == "dˈɑktɚ dˈoʊv ɹˈæn"
    assert say("DHOV ran", word="--") == "dˈoʊv ɹˈæn"


def test_text_cannot_imitate_the_notation() -> None:
    imitation = annotate("dove", "ˈdoʊv")
    assert plain(imitation) == "doveˈdoʊv"
    assert plain("An ordinary “sentence”.") == "An ordinary “sentence”."
