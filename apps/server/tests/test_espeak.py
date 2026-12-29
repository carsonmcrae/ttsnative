# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify text to phonemes with the bundled eSpeak NG library.

Scope: Punctuation, quotes and numbers kept as the voice models expect them, languages, and native failures.
Expected values were produced by phonemizer 3.6.0, which this replaced; they keep existing narration unchanged.
Does NOT belong: How a voice model uses the phonemes (test_kokoro_model.py, test_piper.py).
"""

from __future__ import annotations

import ctypes
import os
import shutil
from collections.abc import Iterator
from pathlib import Path
from types import SimpleNamespace

import espeakng_loader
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
        (f"C:/{'x' * 226}", _windows("C:/XXXXXX~1"), f"C:/{'x' * 226}"),  # the longest path eSpeak can keep
        (f"C:/{'x' * 227}", _windows("C:/XXXXXX~1"), "C:/XXXXXX~1"),
        (f"/{'x' * 158}", None, f"/{'x' * 158}"),
    ],
)
def test_a_data_folder_espeak_cannot_open_is_given_by_its_short_name(
    monkeypatch: pytest.MonkeyPatch, folder: str, windows: SimpleNamespace | None, opened: str
) -> None:
    monkeypatch.setattr(espeak.ctypes, "windll", windows, raising=False)
    assert espeak._openable(folder) == opened


def test_a_deep_data_folder_is_opened_through_a_short_link(monkeypatch: pytest.MonkeyPatch) -> None:
    links: dict[Path, str] = {}
    monkeypatch.setattr(espeak.ctypes, "windll", None, raising=False)
    monkeypatch.setattr(Path, "is_symlink", lambda link: link in links)
    monkeypatch.setattr(Path, "symlink_to", lambda link, folder, target_is_directory: links.update({link: folder}))
    folder = f"/{'x' * 159}"
    opened = [espeak._openable(folder), espeak._openable(folder)]  # the second time after a failed start
    assert links == {Path(opened[0]): folder}
    assert opened[0] == opened[1]
    assert opened[0].endswith("espeak-ng-data")


@pytest.fixture
def fresh_library() -> Iterator[None]:
    def forget() -> None:
        espeak._library.cache_clear()
        espeak._language.clear()

    forget()
    yield
    forget()


@pytest.mark.skipif(os.name == "nt", reason="Windows opens a deep folder by its short name")
@pytest.mark.usefixtures("fresh_library")
def test_speaks_from_deep_inside_an_app(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    folder = tmp_path / ("Contents" * 12) / ("Resources" * 12) / "espeak-ng-data"
    shutil.copytree(espeakng_loader.get_data_path(), folder)
    monkeypatch.setattr(espeakng_loader, "get_data_path", lambda: str(folder))
    assert espeak.phonemes("Hello.", "en-us") == "həlˈoʊ."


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
