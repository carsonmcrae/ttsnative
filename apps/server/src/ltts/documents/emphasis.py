# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Keep authored bold and italic ranges aligned to reading text.

Scope: Normalize inline runs and carry their offsets through segmentation and text revisions.
Does NOT belong: Parsing individual document formats or applying narration rules.
"""

from __future__ import annotations

from bisect import bisect_right
from collections.abc import Iterable, Iterator, Sequence
from dataclasses import replace
from itertools import groupby
from operator import itemgetter

from ltts.documents.markdown_indents import INDENT_SPACE
from ltts.documents.normalize import clean_inline
from ltts.documents.structures import EmphasisSpan, ParagraphFormat, Segment


def _ranges(text: str, parts: Iterable[str]) -> Iterator[tuple[int, int]]:
    """Locate exact consecutive pieces, allowing space at each piece's boundary."""
    start = 0
    for part in parts:
        while start < len(text) and text[start].isspace():
            start += 1
        if not text.startswith(part, start):
            return  # Unicode composition across a formatting boundary can change the characters.
        end = start + len(part)
        yield start, end
        start = end


class InlineText:
    """Collect adjacent same-format text, normalize the original line, and verify its run offsets."""

    def __init__(self) -> None:
        self._parts: list[tuple[str, tuple[bool, bool]]] = []

    def add(self, text: str, emphasis: tuple[bool, bool] = (False, False)) -> None:
        self._parts.append((text, emphasis))

    def has_indent(self) -> bool:
        for part, _ in self._parts:
            if part := part.lstrip(" \t\r\n"):
                return part.startswith(INDENT_SPACE)
        return False

    def finish(self) -> tuple[str, list[EmphasisSpan]]:
        raw = "".join(value for value, _ in self._parts)
        text = clean_inline(raw)
        spans: list[EmphasisSpan] = []
        if not text or not any(any(flags) for _, flags in self._parts):
            return text, spans
        runs = [("".join(part for part, _ in group), flags) for flags, group in groupby(self._parts, key=itemgetter(1))]
        if text == raw:
            offset = 0
            for part, flags in runs:
                if any(flags) and part.strip():
                    spans.append((offset, offset + len(part), *flags))
                offset += len(part)
        else:
            cleaned = [(part, flags) for raw_part, flags in runs if (part := clean_inline(raw_part))]
            ranges = list(_ranges(text, (part for part, _ in cleaned)))
            if ranges and len(ranges) == len(cleaned) and ranges[-1][1] == len(text):
                spans = [
                    (start, end, *flags) for (start, end), (_, flags) in zip(ranges, cleaned, strict=True) if any(flags)
                ]
        return text, spans


def _clip(spans: Sequence[EmphasisSpan], start: int, end: int) -> list[EmphasisSpan]:
    local: list[EmphasisSpan] = []
    index = bisect_right(spans, start, key=itemgetter(1))
    while index < len(spans) and spans[index][0] < end:
        left, right, bold, italic = spans[index]
        local.append((max(start, left) - start, min(end, right) - start, bold, italic))
        index += 1
    return local


def locate_emphasis(text: str, segments: list[Segment], spans: Sequence[EmphasisSpan]) -> None:
    if spans:
        for segment, (start, end) in zip(segments, _ranges(text, (s.text for s in segments)), strict=False):
            segment.emphasis = _clip(spans, start, end)


def _logical_text(segments: Iterable[Segment]) -> tuple[str, list[EmphasisSpan]]:
    """Use the same separators the reading-text editor uses for a logical paragraph."""
    chunks: list[str] = []
    spans: list[EmphasisSpan] = []
    offset = 0
    previous: Segment | None = None
    for segment in segments:
        if previous is not None:
            separator = (
                "\n"
                if previous.boundary == "line"
                else (" " if previous.paragraph_index == segment.paragraph_index else "\n\n")
            )
            chunks.append(separator)
            offset += len(separator)
        chunks.append(segment.text)
        spans.extend((offset + left, offset + right, bold, italic) for left, right, bold, italic in segment.emphasis)
        offset += len(segment.text)
        previous = segment
    return "".join(chunks), spans


def original_formats(segments: list[Segment], existing: dict[int, ParagraphFormat]) -> dict[int, ParagraphFormat]:
    """Preserve the canonical authored runs with the original source, including on paragraph removal."""
    formats = existing.copy()
    for index, group in groupby(segments, key=lambda segment: segment.paragraph_index):
        parts = list(group)
        first = parts[0]
        text, spans = _logical_text(parts)
        if spans or first.indentation is not None:
            formats[index] = replace(
                formats.get(index, ParagraphFormat(text)), text=text, spans=spans, indentation=first.indentation
            )
    return formats


def rebase_spans(text: str, fmt: ParagraphFormat) -> Iterator[EmphasisSpan]:
    """Carry unchanged ranges or a run enclosing the correction forward to the new text."""
    from ltts.documents.comments import changes

    left, right = changes(fmt.text, text)
    end = len(fmt.text) - right
    delta = len(text) - len(fmt.text)
    for old_start, old_stop, bold, italic in fmt.spans:
        start, stop = old_start, old_stop
        if start >= end:
            start, stop = start + delta, stop + delta
        elif stop > left:
            if start > left or stop < end:
                continue
            stop += delta
        if start < stop:
            yield start, stop, bold, italic


def restore_emphasis(segments: list[Segment], original: ParagraphFormat) -> None:
    text, _ = _logical_text(segments)
    locate_emphasis(text, segments, list(rebase_spans(text, original)))
