# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Group measured Kokoro phoneme timings into display-word intervals.

Scope: Match English word groups and bound their millisecond offsets to the rendered clip.
Does NOT belong: Audio caching, the browser's read-along state, or guessed alignment.
"""

from __future__ import annotations

import math
from collections.abc import Iterable, Sequence
from itertools import groupby
from typing import Protocol

WordTimes = tuple[tuple[int, int], ...]
MAX_WORDS = 120


class PhonemeTime(Protocol):
    @property
    def phoneme(self) -> str: ...

    @property
    def start(self) -> float: ...

    @property
    def end(self) -> float: ...


def _spoken_groups(timings: Iterable[PhonemeTime]) -> Iterable[list[PhonemeTime]]:
    for gap, phones in groupby(timings, key=lambda phone: phone.phoneme.isspace()):
        if not gap:
            group = [phone for phone in phones if any(letter.isalpha() for letter in phone.phoneme)]
            if group:
                yield group


def word_times(text: str, timings: Sequence[PhonemeTime], seconds: float) -> WordTimes:
    groups = list(_spoken_groups(timings))
    count = sum(any(letter.isalpha() for letter in token) for token in text.split())
    if not 0 < count <= MAX_WORDS or len(groups) != count:
        return ()
    result: list[tuple[int, int]] = []
    previous = 0
    for group in groups:
        start, end = group[0].start, group[-1].end
        if not math.isfinite(start) or not math.isfinite(end) or end > seconds + 0.001:
            return ()
        low, high = round(start * 1000), round(end * 1000)
        if low < previous or high <= low:
            return ()
        result.append((low, high))
        previous = high
    return tuple(result)
