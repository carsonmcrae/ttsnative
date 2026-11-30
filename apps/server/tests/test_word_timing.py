# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify measured word timing grouping and cached source-text eligibility.

Scope: Validate durations and punctuation, and keep timing data for changed speech off the wire.
Does NOT belong: Phoneme generation quality or front-end highlighting behavior.
"""

from dataclasses import dataclass
from pathlib import Path

import pytest

from ltts.engines.word_timing import word_times
from ltts.synthesis.cache import CachedAudio, encode_word_timing


@dataclass
class Phone:
    phoneme: str
    start: float
    end: float


def test_groups_measured_phonemes_and_ignores_punctuation() -> None:
    phones = [
        Phone("?", 0, 0.01),
        Phone(" ", 0.01, 0.02),
        Phone("h", 0.02, 0.06),
        Phone("i", 0.06, 0.12),
        Phone(" ", 0.12, 0.26),
        Phone("ð", 0.26, 0.32),
        Phone("ə", 0.32, 0.45),
        Phone("!", 0.45, 0.49),
    ]
    assert word_times("? Hi there!", phones, 0.5) == ((20, 120), (260, 450))
    assert word_times("Hi", phones, 0.5) == ()
    assert word_times("!", phones, 0.5) == ()
    assert word_times("word " * 121, phones, 0.5) == ()


@pytest.mark.parametrize(
    ("start", "end"), [(float("nan"), 0.3), (0.1, float("inf")), (0.1, 1.0), (-0.1, 0.4), (0.2, 0.2)]
)
def test_rejects_word_intervals_outside_the_audio(start: float, end: float) -> None:
    assert word_times("Word.", [Phone("w", start, end)], 0.5) == ()


def test_cache_only_returns_timings_for_the_original_words(tmp_path: Path) -> None:
    data = encode_word_timing("One two.", ((0, 100), (200, 300)))
    audio = CachedAudio("test", tmp_path / "test.wav", 0.5, data)
    assert audio.words_for("One two.") == "[[0,100],[200,300]]"
    assert audio.words_for("One different.") is None
    assert CachedAudio("old", audio.path, 0.5).words_for("One two.") is None
    assert encode_word_timing("One two.", ()) is None
