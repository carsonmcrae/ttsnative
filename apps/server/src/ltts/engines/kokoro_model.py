# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
# Portions Copyright (c) 2025 github.com/thewh1teagle (kokoro-onnx 0.6.1, MIT)
"""Purpose: Run the Kokoro ONNX model: text to phonemes, phonemes to 24 kHz audio and the time of each phoneme.

Scope: Splits phonemes the model can't read in one pass, picks the style for their length, trims the silence at
each end, lengthens short pauses after punctuation and reports when every phoneme is spoken. Batching, pause
placement and their constants are ported from kokoro-onnx, so existing narration sounds the same.
Does NOT belong: Loading or verifying model files (``kokoro.py``), text to phonemes (``espeak.py``).
"""

from __future__ import annotations

import json
import re
from collections.abc import Iterator
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

import numpy as np

from ltts.audio import Float32Array
from ltts.engines.espeak import phonemes as to_phonemes

if TYPE_CHECKING:
    from onnxruntime import InferenceSession

SAMPLE_RATE = 24_000
MAX_PHONEMES = 510
SENTENCE_MARKS, SENTENCE_PAUSE = ".!?…", 0.25
CLAUSE_MARKS, CLAUSE_PAUSE = ",;:", 0.1

# Least to most disruptive place to cut. Punctuation stays with the text before it, as in training.
_BOUNDARIES = tuple(re.compile(cut) for cut in (rf"(?<=[{SENTENCE_MARKS}])\s+", rf"(?<=[{CLAUSE_MARKS}])\s+", r"\s+"))
_TRIM_WINDOW, _TRIM_HOP, _TRIM_DB = 2048, 512, 60
# A 10 ms frame this far below the loudest one is part of a pause, which usually starts or ends within 150 ms
# of the mark's own time.
_FRAME, _QUIET_DB, _REACH = SAMPLE_RATE // 100, -40, 15


@dataclass(frozen=True, slots=True)
class Timing:
    """When a phoneme is spoken, in seconds from the start of the audio."""

    phoneme: str
    start: float
    end: float


def _pieces(phonemes: str, level: int = 0) -> Iterator[str]:
    if len(phonemes) <= MAX_PHONEMES:
        if phonemes:
            yield phonemes
        return
    for index in range(level, len(_BOUNDARIES)):
        parts = _BOUNDARIES[index].split(phonemes)
        if len(parts) > 1:
            for part in parts:
                yield from _pieces(part.strip(), index + 1)
            return
    for start in range(0, len(phonemes), MAX_PHONEMES):  # one unbroken run
        yield phonemes[start : start + MAX_PHONEMES]


def _pack(pieces: list[str], limit: int) -> list[str]:
    batches = [pieces[0]]
    for piece in pieces[1:]:
        if len(batches[-1]) + 1 + len(piece) > limit:
            batches.append(piece)
        else:
            batches[-1] += f" {piece}"
    return batches


def split_phonemes(phonemes: str) -> list[str]:
    """Batches the model can read in one pass, evenly sized because a short one sounds different from the rest."""
    pieces = list(_pieces(phonemes.strip()))
    if not pieces:
        return []
    fewest = len(_pack(pieces, MAX_PHONEMES))
    low, high = max(map(len, pieces)), MAX_PHONEMES
    while low < high:
        middle = (low + high) // 2
        if len(_pack(pieces, middle)) <= fewest:
            high = middle
        else:
            low = middle + 1
    return _pack(pieces, low)


def _pause_for(mark: str) -> float:
    if mark and mark in SENTENCE_MARKS:
        return SENTENCE_PAUSE
    return CLAUSE_PAUSE if mark and mark in CLAUSE_MARKS else 0.0


def _speech(audio: Float32Array) -> tuple[int, int]:
    """Where the sound starts and ends: windows within 60 dB of the loudest."""
    padded = np.pad(audio, _TRIM_WINDOW // 2)
    windows = np.lib.stride_tricks.sliding_window_view(padded, _TRIM_WINDOW)[::_TRIM_HOP]
    power = np.maximum(np.mean(np.square(windows), axis=1, dtype=np.float32), 1e-10)
    loud = np.flatnonzero(10 * np.log10(power) - 10 * np.log10(power.max()) > -_TRIM_DB)
    return int(loud[0]) * _TRIM_HOP, min(len(audio), int(loud[-1] + 1) * _TRIM_HOP)


def _lengthen_pauses(audio: Float32Array, timings: list[Timing]) -> tuple[Float32Array, list[Timing]]:
    """Top up a short pause after a mark, inside the silence the model left, and move later timings along."""
    usable = len(audio) // _FRAME * _FRAME
    loudness = np.sqrt((audio[:usable].reshape(-1, _FRAME) ** 2).mean(1))
    quiet = loudness <= float(loudness.max()) * 10 ** (_QUIET_DB / 20)
    parts, moved, cut, shift = list[Float32Array](), list[Timing](), 0, 0.0
    for timing in timings:
        moved.append(Timing(timing.phoneme, timing.start + shift, timing.end + shift))
        wanted = _pause_for(timing.phoneme)
        at = int(timing.end * SAMPLE_RATE) // _FRAME
        near = [index for index in range(at - _REACH, at + _REACH + 1) if 0 <= index < len(quiet) and quiet[index]]
        if not wanted or not near:
            continue  # a mark the model read straight through is left alone
        start = end = min(near, key=lambda index: abs(index - at))
        while start > 0 and quiet[start - 1]:
            start -= 1
        while end + 1 < len(quiet) and quiet[end + 1]:
            end += 1
        length = end - start + 1
        missing = wanted - length * 0.01
        if missing <= 0:
            continue
        middle = (start + length // 2) * _FRAME
        parts += [audio[cut:middle], np.zeros(int(missing * SAMPLE_RATE), dtype=audio.dtype)]
        cut = middle
        shift += missing
    return np.concatenate([*parts, audio[cut:]]), moved


class KokoroModel:
    def __init__(self, session: InferenceSession, voices_path: str):
        self._session = session
        self._voices = np.load(voices_path)
        self.vocabulary: dict[str, int] = json.loads(session.get_modelmeta().custom_metadata_map["kokoro_config"])[
            "vocab"
        ]

    def get_voices(self) -> list[str]:
        return sorted(self._voices.keys())

    def get_voice_style(self, name: str) -> Float32Array:
        style: Float32Array = self._voices[name]
        return style

    def create_timed(self, text: str, style: Float32Array, pace: float, language: str) -> tuple[Any, list[Timing]]:
        """The audio of ``text`` and when each of its phonemes is spoken."""
        known = "".join(symbol for symbol in to_phonemes(text, language) if symbol in self.vocabulary)
        batches = split_phonemes(" ".join(known.split()))
        if not batches:
            raise ValueError("No phonemes to speak")
        parts, timings, offset = list[Float32Array](), list[Timing](), 0
        for number, batch in enumerate(batches, start=1):
            audio, edges = self._batch(batch, style, pace)
            starts = (edges + offset) / SAMPLE_RATE
            timings += [Timing(symbol, float(starts[i]), float(starts[i + 1])) for i, symbol in enumerate(batch)]
            pause = _pause_for(batch[-1]) if number < len(batches) else 0.0
            parts += [audio, np.zeros(int(pause * SAMPLE_RATE), dtype=audio.dtype)]
            offset += len(audio) + len(parts[-1])
        return _lengthen_pauses(np.concatenate(parts), timings)

    def _batch(self, phonemes: str, style: Float32Array, pace: float) -> tuple[Float32Array, Any]:
        """One pass of the model without the silence at its ends, and the sample each phoneme starts at."""
        tokens = [0, *(self.vocabulary[symbol] for symbol in phonemes), 0]
        feeds = {
            "input_ids": np.array([tokens], dtype=np.int64),
            # One style row per phoneme count.
            "style": np.asarray(style[min(len(phonemes), len(style)) - 1], dtype=np.float32),
            "speed": np.array([pace], dtype=np.float32),
        }
        waveform, duration = self._session.run(["waveform", "duration"], feeds)
        audio = np.asarray(waveform).ravel()
        frames = np.concatenate([[0], np.cumsum(np.asarray(duration).ravel())])
        edges = np.round(frames * (len(audio) / frames[-1])).astype(np.int64)[1:]
        start, end = _speech(audio)
        return audio[start:end], np.clip(edges - start, 0, end - start)
