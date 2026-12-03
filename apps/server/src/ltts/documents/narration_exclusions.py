# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Omit selected character ranges from speech while keeping their source text intact.

Scope: Clip ranges to voice slices, repair joins, and identify text with nothing left to say.
Does NOT belong: Storing ranges or synthesizing audio.
"""

from __future__ import annotations

import unicodedata

Ranges = tuple[tuple[int, int], ...]
_PAIRS = dict(zip("([{“‘«‹\"'", ")]}”’»›\"'", strict=True))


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


def exclude(text: str, ranges: Ranges) -> str:
    """Omit sorted disjoint ranges and tidy only the joins their removal introduces."""
    if not ranges:
        return text
    chunks: list[str] = []
    cursor = 0
    for index, (start, stop) in enumerate(ranges):
        end = stop
        before = text[cursor:start]
        next_start = ranges[index + 1][0] if index + 1 < len(ranges) else len(text)
        after = text[end:next_start]
        before_edge = before.rstrip()
        after_edge = after.lstrip()
        # Where the ignored text was the only content between a pair of delimiters, leave the
        # empty pair out of speech too. Keep the original text and annotation offsets unchanged.
        wrapped = bool(before_edge and after_edge and _PAIRS.get(before_edge[-1]) == after_edge[0])
        if wrapped:
            before = before_edge[:-1]
            end += len(after) - len(after_edge) + 1
            after = text[end:next_start]
            before_edge = before.rstrip()
            after_edge = after.lstrip()
        if before_edge and after_edge and before_edge[-1] in ".,;:!?" and before_edge[-1] == after_edge[0]:
            end += len(after) - len(after_edge) + 1
        elif (
            before
            and after
            and _word_char(before[-1])
            and _word_char(after[0])
            # Preserve a break when the omission removed delimiters, but permit removing just
            # part of a word. For example, leave "word [note] word" with two words.
            and (wrapped or any(not _word_char(char) for char in text[start:stop]))
        ):
            before += " "
        chunks.append(before)
        cursor = end
    chunks.append(text[cursor:])
    return " ".join("".join(chunks).split())
