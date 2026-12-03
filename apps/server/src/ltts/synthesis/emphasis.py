# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Apply local emphasis to measured word timings without resynthesizing a phrase.

Scope: Map authored ranges to spoken words and apply tapered, bounded gain to their audio.
Does NOT belong: Voice inference, word timing production, or sentence-wide pace settings.
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Sequence
from itertools import groupby

import numpy as np

from ltts.audio import Float32Array
from ltts.documents.narration_exclusions import Ranges, exclude, retained
from ltts.documents.narration_rules import Emphasis, EmphasisSpans
from ltts.engines.registry import ResolvedVoice
from ltts.engines.word_timing import MAX_WORDS, WordTimes

WordFocus = tuple[tuple[int, Emphasis], ...]
_GAINS_DB: dict[Emphasis, float] = {"subtle": 1.5, "moderate": 3.0}
_HEADROOM = 0.98
_RAMP_S = 0.025


def supported(voice: ResolvedVoice) -> bool:
    return voice.engine.id == "kokoro" and voice.spec.language_code.startswith("en")


def _words(text: str) -> list[re.Match[str]]:
    # Match the grouping used by Kokoro's measured word timings, including its treatment of numbers.
    return [token for token in re.finditer(r"\S+", text) if any(char.isalpha() for char in token[0])]


def word_count(text: str) -> int:
    return len(_words(text))


def _word_focus(text: str, ranges: EmphasisSpans) -> WordFocus:
    found: list[tuple[int, Emphasis]] = []
    for index, word in enumerate(_words(text)):
        levels = [
            level
            for left, right, level in ranges
            if any(char.isalpha() for char in text[max(left, word.start()) : min(right, word.end())])
        ]
        if levels:
            found.append((index, max(levels, key=_GAINS_DB.__getitem__)))
    return tuple(found)


def reading_source(text: str, start: int, ranges: EmphasisSpans, ignored: Ranges) -> tuple[str, WordFocus]:
    """Locate authored words by their actual retained characters, including repeated words."""
    local = tuple(
        (max(left - start, 0), min(right - start, len(text)), level)
        for left, right, level in ranges
        if left < start + len(text) and right > start
    )
    if not local:
        return exclude(text, ignored), ()
    if not ignored:
        return text, _word_focus(text, local)
    parts = []
    surviving: list[tuple[int, int, Emphasis]] = []
    offset = 0
    for origin, part in retained(text, ignored):
        end = origin + len(part.rstrip())
        surviving.extend(
            (offset + max(left - origin, 0), offset + min(right, end) - origin, level)
            for left, right, level in local
            if left < end and right > origin
        )
        parts.append(part)
        offset += len(part)
    together = "".join(parts)
    return " ".join(together.split()), _word_focus(together, tuple(surviving)) if surviving else ()


def _word_keys(text: str) -> list[str]:
    keys = []
    for word in _words(text):
        value = word[0].replace("’", "'").casefold()
        indices = [index for index, char in enumerate(value) if char.isalnum()]
        keys.append(value[indices[0] : indices[-1] + 1])
    return keys


def _matching_prefix(left: Sequence[str], right: Sequence[str]) -> int:
    return next(
        (index for index, (a, b) in enumerate(zip(left, right, strict=False)) if a != b),
        min(len(left), len(right)),
    )


def spoken_focus(source: str, spoken: str, focus: WordFocus) -> WordFocus:
    """Map stable word anchors and a single bounded pronunciation replacement."""
    if not focus:
        return ()
    source_keys, spoken_keys = _word_keys(source), _word_keys(spoken)
    if not 0 < len(spoken_keys) <= MAX_WORDS:
        return ()
    if source_keys == spoken_keys:
        return focus
    prefix = _matching_prefix(source_keys, spoken_keys)
    suffix = _matching_prefix(source_keys[prefix:][::-1], spoken_keys[prefix:][::-1])
    source_end, spoken_end = len(source_keys) - suffix, len(spoken_keys) - suffix
    source_counts, spoken_counts = Counter(source_keys), Counter(spoken_keys)
    found = []
    for index, level in focus:
        if index < prefix or index >= source_end:
            key = source_keys[index]
            if source_counts[key] == spoken_counts[key]:
                target = index if index < prefix else index + spoken_end - source_end
                found.append((target, level))
        elif source_end - prefix == 1 and source_counts[source_keys[index]] == 1:
            # One visible word between stable neighbors can be spoken as several words.
            found.extend((target, level) for target in range(prefix, spoken_end))
    return tuple(found)


def apply(
    samples: Float32Array,
    rate: int,
    times: WordTimes,
    focus: WordFocus,
    *,
    expected_words: int,
) -> Float32Array:
    """Raise local gain inside timed words, keeping every sample outside those words intact."""
    if not focus or len(times) != expected_words:
        return samples
    changed = samples.copy()
    # Coalesce neighboring words at the same level so the gain stays smooth across one phrase.
    blocks = groupby(enumerate(focus), key=lambda row: (row[1][0] - row[0], row[1][1]))
    for (_, level), block in blocks:
        words = [item[1][0] for item in block]
        low = round(times[words[0]][0] * rate / 1000)
        high = min(len(samples), round(times[words[-1]][1] * rate / 1000))
        if low < 0 or high - low < 2:
            continue
        frame = changed[low:high]
        peak = float(np.max(np.abs(frame)))
        if not 0 < peak < _HEADROOM:
            continue
        boost = min(10 ** (_GAINS_DB[level] / 20), _HEADROOM / peak) - 1
        length = min(max(1, round(rate * _RAMP_S)), len(frame) // 2)
        ramp = (1 - np.cos(np.linspace(0, np.pi, length, dtype=np.float32))) / 2
        frame[:length] *= 1 + boost * ramp
        frame[length:-length] *= 1 + boost
        frame[-length:] *= 1 + boost * ramp[::-1]
    return changed
