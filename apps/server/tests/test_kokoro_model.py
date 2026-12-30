# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify how the Kokoro model is fed and its audio assembled, with a stand-in for the network.

Scope: Splitting long text into passes, style selection, trimming, pauses after punctuation and phoneme times.
Does NOT belong: Phonemes themselves (test_espeak.py) or real inference (test_inference.py).
"""

from __future__ import annotations

import json
from itertools import pairwise
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import numpy as np
import pytest

from ltts.engines import kokoro_model
from ltts.engines.kokoro_model import MAX_PHONEMES, SAMPLE_RATE, KokoroModel, split_phonemes

FRAME = 600  # samples per duration unit


class FakeSession:
    """Speaks each token as four units of tone and spaces, marks and padding as silence."""

    def __init__(self, vocabulary: str, gap: int = 4) -> None:
        self.vocabulary, self.gap = {symbol: at for at, symbol in enumerate(vocabulary, start=1)}, gap
        self.feeds: list[dict[str, Any]] = []

    def get_modelmeta(self) -> SimpleNamespace:
        return SimpleNamespace(custom_metadata_map={"kokoro_config": json.dumps({"vocab": self.vocabulary})})

    def run(self, names: list[str], feeds: dict[str, Any]) -> list[np.ndarray]:
        assert names == ["waveform", "duration"]
        self.feeds.append(feeds)
        letters = {at for symbol, at in self.vocabulary.items() if symbol.isalpha()}
        units = [(4, 0.5) if token in letters else (self.gap, 0.0) for token in feeds["input_ids"][0]]
        audio = np.concatenate([np.full(count * FRAME, level, np.float32) for count, level in units])
        return [audio[None], np.array([count for count, _ in units], dtype=np.int64)]


@pytest.fixture
def make(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Any:
    monkeypatch.setattr(kokoro_model, "to_phonemes", lambda text, language: f"{text}☃" if language == "en-us" else "")
    styles = {name: np.arange(8, dtype=np.float32).reshape(4, 2) + add for name, add in (("b", 100), ("a", 0))}
    np.savez(tmp_path / "voices.npz", **styles)

    def build(session: FakeSession) -> KokoroModel:
        return KokoroModel(session, str(tmp_path / "voices.npz"))  # type: ignore[arg-type]

    return build


def test_speaks_one_pass_with_the_style_for_its_length(make: Any) -> None:
    session = FakeSession("ab .")
    model = make(session)
    assert model.get_voices() == ["a", "b"]
    audio, timings = model.create_timed("ab  a", model.get_voice_style("a"), 1.25, "en-us")
    (feeds,) = session.feeds
    np.testing.assert_array_equal(feeds["input_ids"], [[0, 1, 2, 3, 1, 0]])  # unknown symbols never reach the model
    np.testing.assert_array_equal(feeds["style"], [6, 7])  # four phonemes use the fourth row
    assert feeds["speed"].tolist() == [1.25] and feeds["speed"].dtype == np.float32
    assert [timing.phoneme for timing in timings] == list("ab a")
    # The padding is trimmed to within one analysis window of the sound, and the times move with it.
    lead = timings[0].start * SAMPLE_RATE
    assert 0 < lead <= 2048 and audio[round(lead) - 1] == 0 and audio[round(lead)] == 0.5
    assert timings[-1].end * SAMPLE_RATE <= len(audio) < 6 * 4 * FRAME
    model.create_timed("abababab", model.get_voice_style("b"), 1.0, "en-us")
    np.testing.assert_array_equal(session.feeds[-1]["style"], [106, 107])  # longer than the table: its last row


@pytest.mark.parametrize(
    "mark,gap,wanted",
    [(".", 4, 0.25), (",", 1, 0.1), (".", 14, 0.35), ("-", 1, 0.025)],
    ids=["short sentence pause", "short clause pause", "already long enough", "not a pause mark"],
)
def test_tops_up_short_pauses_after_punctuation(make: Any, mark: str, gap: int, wanted: float) -> None:
    model = make(FakeSession(f"ab{mark}", gap))
    audio, timings = model.create_timed(f"a{mark}b", model.get_voice_style("a"), 1.0, "en-us")
    sound = np.flatnonzero(audio)
    longest = int(np.diff(sound).max() - 1) / SAMPLE_RATE
    assert longest == pytest.approx(wanted, abs=0.011)
    assert audio[round(timings[-1].start * SAMPLE_RATE) + 5] == 0.5  # later times moved with the audio


def test_a_mark_the_model_reads_straight_through_gets_no_gap(make: Any) -> None:
    model = make(FakeSession("ab.", gap=0))
    audio, _ = model.create_timed("aaaab.baaaa", model.get_voice_style("a"), 1.0, "en-us")
    assert np.count_nonzero(audio) == 10 * 4 * FRAME == len(audio)


def test_text_with_nothing_to_say_is_refused(make: Any) -> None:
    model = make(FakeSession("ab"))
    with pytest.raises(ValueError, match="No phonemes"):
        model.create_timed("☃", model.get_voice_style("a"), 1.0, "en-us")


def test_long_text_is_read_in_even_passes_joined_with_a_pause(make: Any) -> None:
    session = FakeSession("ab .,")
    model = make(session)
    text = " ".join(["a" * 199 + "."] * 4)
    audio, timings = model.create_timed(text, model.get_voice_style("a"), 1.0, "en-us")
    assert [feeds["input_ids"].size - 2 for feeds in session.feeds] == [401, 401]
    assert len(timings) == 802 and all(a.end <= b.start + 1e-9 for a, b in pairwise(timings))
    assert timings[-1].end <= len(audio) / SAMPLE_RATE + 1e-9
    # Between the passes there is a sentence pause; a pass ending mid-clause runs straight on.
    middle = audio[round(timings[400].start * SAMPLE_RATE) : round(timings[401].start * SAMPLE_RATE)]
    assert 0.25 <= len(middle) / SAMPLE_RATE < 0.6


def test_splits_at_the_least_disruptive_boundary() -> None:
    assert split_phonemes("  ") == []
    assert split_phonemes(" hˈaɪ. ") == ["hˈaɪ."]
    clause = f"{'a' * 300}, {'b' * 300}. {'c' * 200}."
    assert [len(part) for part in split_phonemes(clause)] == [301, 503]
    words = " ".join(["abcd"] * 300)
    parts = split_phonemes(words)
    assert " ".join(parts) == words and [len(part) for part in parts] == [499, 499, 499]
    unbroken = "x" * (MAX_PHONEMES * 2 + 5)
    assert [len(part) for part in split_phonemes(unbroken)] == [510, 510, 5]
