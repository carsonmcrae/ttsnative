# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Omit selected character ranges from speech while keeping their source text intact.

Scope: Clip ranges to voice slices, repair joins, and identify text with nothing left to say.
Does NOT belong: Storing ranges or synthesizing audio.
"""

from __future__ import annotations

import unicodedata
from collections.abc import Iterator

from ltts.documents.normalize import SENTENCE_ENDS

Ranges = tuple[tuple[int, int], ...]
_PAIRS = dict(zip("([{“‘«‹\"'", ")]}”’»›\"'", strict=True))
_SEPARATORS = frozenset(",;:—―")
_TERMINATORS = frozenset(SENTENCE_ENDS)


def has_speech(text: str) -> bool:
    """Keep words, digits and potentially spoken symbols, even when they stand alone."""
    return any(char.isalnum() or char in "@&%#" or unicodedata.category(char).startswith("S") for char in text)


def within(ranges: Ranges, start: int, end: int) -> Ranges:
    """Take the part of each range inside one voice's slice and use its local offsets."""
    return tuple(
        (max(left, start) - start, min(right, end) - start) for left, right in ranges if left < end and right > start
    )


def _word_char(char: str) -> bool:
    return char.isalnum() or char == "_" or unicodedata.category(char).startswith("M")


def _empty_wrappers(before: str, after: str) -> tuple[int, int]:
    """Find all balanced wrappers left empty at an omission, including nested pairs."""
    kept, removed = len(before), 0
    left, right = kept - 1, removed
    while left >= 0 and right < len(after):
        while left >= 0 and before[left].isspace():
            left -= 1
        while right < len(after) and after[right].isspace():
            right += 1
        if left < 0 or right == len(after) or _PAIRS.get(before[left]) != after[right]:
            break
        kept, removed = left, right + 1
        left, right = kept - 1, removed
    return kept, removed


def _tidy_separators(before: str, after: str, *, initial: bool, final: bool) -> tuple[str, int]:
    """Keep sentence endings while dropping separators left without preceding or following speech."""
    left = before.rstrip()
    right = after.lstrip()
    outer = len(after) - len(right)
    if initial and right[:1] in _SEPARATORS:
        tail = right[1:]
        return left, outer + 1 + len(tail) - len(tail.lstrip())
    if left[-1:] in _SEPARATORS and (right[:1] in _TERMINATORS or (final and not right)):
        return left[:-1], 0
    if left and right and left[-1] in ".,;:!?" and left[-1] == right[0]:
        return before, outer + 1
    return before, 0


def retained(text: str, ranges: Ranges) -> Iterator[tuple[int, str]]:
    """Yield each kept slice with its original offset and any needed separating space."""
    cursor = 0
    at_start = True
    for index, (start, stop) in enumerate(ranges):
        end = stop
        before = text[cursor:start]
        next_start = ranges[index + 1][0] if index + 1 < len(ranges) else len(text)
        after = text[end:next_start]
        # Suppress empty delimiters without moving the stored annotation.
        kept, removed = _empty_wrappers(before, after)
        before, after = before[:kept], after[removed:]
        end += removed
        at_start = at_start and all(char in _PAIRS or char.isspace() for char in before)
        before, separators = _tidy_separators(before, after, initial=at_start, final=next_start == len(text))
        end += separators
        after = after[separators:]
        if (
            before
            and after
            and _word_char(before[-1])
            and _word_char(after[0])
            # Preserve a break when the omission removed delimiters, but permit removing just
            # part of a word. For example, leave "word [note] word" with two words.
            and (removed or any(not _word_char(char) for char in text[start:stop]))
        ):
            before += " "
        yield cursor, before
        cursor = end
    yield cursor, text[cursor:]


def exclude(text: str, ranges: Ranges) -> str:
    """Omit sorted disjoint ranges and tidy only the joins their removal introduces."""
    if not ranges:
        return text
    return " ".join("".join(chunk for _, chunk in retained(text, ranges)).split())
