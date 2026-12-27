# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Rebase speech-only ranges through an unambiguous paragraph correction.

Scope: Map stored offsets to revised sentences and reject edits that overlap an omission.
Does NOT belong: Creating omissions through the API or removing text from speech.
"""

from __future__ import annotations

import sqlite3
from collections import defaultdict
from collections.abc import Iterable
from itertools import pairwise

from ltts.documents.comments import changes
from ltts.documents.ignored_text import KIND, decode_ranges
from ltts.documents.narration_exclusions import Ranges
from ltts.documents.structures import Segment
from ltts.errors import ConflictError


def _layout(parts: Iterable[tuple[int, str, str]]) -> tuple[str, list[int]]:
    """Use the reader editor's logical separators and return the offset of each sentence."""
    chunks: list[str] = []
    offsets: list[int] = []
    size = 0
    paragraph, boundary = None, ""
    for index, text, end in parts:
        if paragraph is not None:
            separator = " " if paragraph == index else "\n\n"
            if boundary == "line":
                separator = "\n"
            chunks.append(separator)
            size += len(separator)
        offsets.append(size)
        chunks.append(text)
        size += len(text)
        paragraph, boundary = index, end
    return "".join(chunks), offsets


def _unsafe_edit() -> ConflictError:
    return ConflictError(
        "This edit overlaps or makes text ignored in narration ambiguous. "
        "Choose Read aloud again for that text, then retry.",
        code="ignored_text_overlap",
    )


def _translate(before: str, after: str, spans: list[tuple[int, int, int]], exact_deltas: dict[int, int]) -> Ranges:
    if before == after:
        return tuple((start, end) for start, end, _ in spans)
    left, right = changes(before, after)
    reverse_right, reverse_left = changes(before[::-1], after[::-1])
    # Repeated text can make an insertion or deletion fit in more than one place. Keep only
    # positions that are outside the edit in both the first and the last possible placement.
    stable_prefix = min(left, reverse_left)
    stable_suffix = len(before) - min(right, reverse_right)
    delta = len(after) - len(before)
    rebased: list[tuple[int, int]] = []
    for start, end, index in spans:
        if end <= stable_prefix:
            rebased.append((start, end))
        elif start >= stable_suffix:
            rebased.append((start + delta, end + delta))
        elif index in exact_deltas:
            shift = exact_deltas[index]
            rebased.append((start + shift, end + shift))
        else:
            raise _unsafe_edit()
    rebased.sort()
    if any(right[0] < left[1] for left, right in pairwise(rebased)):
        raise _unsafe_edit()
    return tuple(rebased)


def move_ignored_ranges(
    conn: sqlite3.Connection,
    document: str,
    start: int,
    old: list[sqlite3.Row],
    new: list[Segment],
    sentence_anchors: dict[int, tuple[int, bool]],
) -> dict[int, Ranges]:
    """Detach the affected ranges before segment indexes shift. Return the safe new locations."""
    affected = {
        index: decode_ranges(value)
        for index, value in conn.execute(
            """SELECT segment_idx,value FROM segment_annotations
           WHERE document_id=? AND kind=? AND segment_idx>=? AND segment_idx<?""",
            (document, KIND, start, start + len(old)),
        )
    }
    if not affected:
        return {}
    before, offsets = _layout((row["paragraph_idx"], row["text"], row["boundary"]) for row in old)
    after, new_offsets = _layout((seg.paragraph_index, seg.text, seg.boundary) for seg in new)
    spans = [
        (offset + extra, offset + end, row["idx"])
        for offset, row in zip(offsets, old, strict=True)
        for extra, end in affected.get(row["idx"], ())
    ]
    # Use the same unchanged, unique sentence anchors as bookmarks and sentence styles.
    # An approximate sentence correspondence is insufficient for a speech exclusion.
    exact_deltas = {
        index: new_offsets[target - start] - offsets[index - start]
        for index, (target, exact) in sentence_anchors.items()
        if exact and index in affected
    }
    rebased = iter(_translate(before, after, spans, exact_deltas))
    current = next(rebased, None)
    mapped: dict[int, list[tuple[int, int]]] = defaultdict(list)
    for index, (offset, segment) in enumerate(zip(new_offsets, new, strict=True), start=start):
        end = offset + len(segment.text)
        while current is not None and current[0] < end:
            left, right = max(current[0], offset), min(current[1], end)
            if left < right:
                mapped[index].append((left - offset, right - offset))
            if current[1] > end:
                break
            current = next(rebased, None)
    conn.executemany(
        "DELETE FROM segment_annotations WHERE document_id=? AND segment_idx=? AND kind=?",
        ((document, index, KIND) for index in affected),
    )
    return {index: tuple(ranges) for index, ranges in mapped.items()}
