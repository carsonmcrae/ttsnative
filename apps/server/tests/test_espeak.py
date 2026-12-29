# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify text to phonemes with the bundled eSpeak NG library.

Scope: Punctuation, quotes and numbers kept as the voice models expect them, languages, and native failures.
Expected values were produced by phonemizer 3.6.0, which this replaced; they keep existing narration unchanged.
Does NOT belong: How a voice model uses the phonemes (test_kokoro_model.py, test_piper.py).
"""

from __future__ import annotations

import ctypes
from collections.abc import Iterator
from types import SimpleNamespace

import pytest

from ltts.engines import espeak


@pytest.mark.parametrize(
    "text,spoken",
    [
        ("Hello, world.", "həlˈoʊ, wˈɜːld."),
        ("Wait... what?! (Really)", "wˈeɪt... wˌʌt?! (ɹˈiəli)"),
        ("a — b; c: d", "ˈeɪ — bˈiː; sˈiː: dˈiː"),
        # A point or comma inside a number is read as part of it; a colon still separates.
        ("5,000 people ran 3.5 km", "fˈaɪv θˈaʊzənd pˈiːpəl ɹˈæn θɹˈiː pɔɪnt fˈaɪv kˌeɪˈɛm"),
        ("5:15", "fˈaɪv:fˈɪftiːn"),
        # Words still link across a quote or bracket: "fiddler" gains an r, "down" and "to" lose their stress.
        ("the fiddler (an artful dog)", "ðə fˈɪdlɚɹ (ɐn ˈɑːɹtfəl dˈɑːɡ)"),
        ("They often “came down” handsomely", "ðeɪ ˈɔfən “kˈeɪm dˌaʊn” hˈændsʌmli"),
        ("the reply to “bears”", "ðə ɹᵻplˈaɪ tə “bˈɛɹz”"),
        # Read as a whole, eSpeak joins "of the" into one word, so the quote is placed by the separate readings.
        ("a cry of “The trial", "ɐ kɹˈaɪ ʌv “ðə tɹˈaɪəl"),
        # Nothing is spoken between two marks.
        ("Really. ‘ ’ — Yes", "ɹˈiəli. — jˈɛs"),
        ("One\ntwo\n\n", "wˌʌn tˈuː"),
        ("...", "..."),
        ("", ""),
    ],
)
def test_reads_american_english_and_keeps_its_punctuation(text: str, spoken: str) -> None:
    assert espeak.phonemes(text, "en-us") == spoken


def test_switches_language_between_calls() -> None:
    assert espeak.phonemes("the fiddler (an artful dog)", "en-gb") == "ðə fˈɪdləɹ (ɐn ˈɑːtfəl dˈɒɡ)"
    assert espeak.phonemes("Dov'è la stazione?", "it") == espeak.phonemes("Dov'è la stazione?", "it")
    assert espeak.phonemes("Hello.", "en-us") == "həlˈoʊ."


def test_an_unknown_language_is_refused_without_affecting_the_next_call() -> None:
    with pytest.raises(ValueError, match="no voice for xx-nowhere"):
        espeak.phonemes("Hello.", "xx-nowhere")
    assert espeak.phonemes("Hello.", "en-us") == "həlˈoʊ."


def _windows(short: str) -> SimpleNamespace:
    def answer(_folder: str, found: ctypes.Array[ctypes.c_wchar], _length: int) -> None:
        found.value = short

    return SimpleNamespace(kernel32=SimpleNamespace(GetShortPathNameW=answer))


@pytest.mark.parametrize(
    "folder,windows,opened",
    [
        ("C:/Users/Jose/data", _windows("C:/Users/JOSE~1/data"), "C:/Users/Jose/data"),
        ("C:/Users/Łucja/data", _windows("C:/Users/UCJA~1/data"), "C:/Users/UCJA~1/data"),
        ("G:/Łucja/data", _windows(""), "G:/Łucja/data"),  # a drive without short names
        ("/home/łucja/data", None, "/home/łucja/data"),
    ],
)
def test_a_data_folder_with_other_letters_is_opened_by_its_short_name(
    monkeypatch: pytest.MonkeyPatch, folder: str, windows: SimpleNamespace | None, opened: str
) -> None:
    monkeypatch.setattr(espeak.ctypes, "windll", windows, raising=False)
    assert espeak._openable(folder) == opened


@pytest.fixture
def fresh_library() -> Iterator[None]:
    espeak._library.cache_clear()
    yield
    espeak._library.cache_clear()


@pytest.mark.usefixtures("fresh_library")
def test_a_library_that_cannot_start_is_reported(monkeypatch: pytest.MonkeyPatch) -> None:
    broken = SimpleNamespace(
        espeak_TextToPhonemes=SimpleNamespace(),
        espeak_SetVoiceByProperties=SimpleNamespace(),
        espeak_Initialize=lambda *_: -1,
    )
    monkeypatch.setattr(espeak.ctypes, "CDLL", lambda _path: broken)
    with pytest.raises(RuntimeError, match="couldn't start"):
        espeak.phonemes("Hello.", "en-us")
