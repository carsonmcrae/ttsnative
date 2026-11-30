# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Track outer and nested quotations across existing manuscript segments.

Scope: Return original text spans and group them by the actual opening and closing marks.
Does NOT belong: Speaker attribution, sentence segmentation, or synthesis.
"""

from __future__ import annotations

from dataclasses import dataclass

_OPEN = {'"': '"', "'": "'", "“": "”", "‘": "’", "«": "»", "‹": "›"}
_APOSTROPHES = frozenset(("'", "’"))
_ELISIONS = frozenset(("tis", "twas", "em", "cause", "til", "round", "bout"))
_MAX_NESTING = 8


@dataclass(frozen=True, slots=True)
class Span:
    text: str
    start: int
    end: int
    quote: int | None = None
    closed: bool = False


def append_span(
    spans: list[Span], text: str, start: int, end: int, quote: int | None = None, *, closed: bool = False
) -> None:
    raw = text[start:end]
    value = raw.strip()
    if value:
        start += len(raw) - len(raw.lstrip())
        spans.append(Span(value, start, start + len(value), quote, closed))


def _apostrophe(text: str, index: int) -> bool:
    return (
        text[index] in _APOSTROPHES
        and 0 < index < len(text) - 1
        and text[index - 1].isalnum()
        and text[index + 1].isalnum()
    )


def _elision(text: str, index: int) -> bool:
    if text[index] != "'":
        return False
    after = text[index + 1 :]
    end = next((i for i, ch in enumerate(after) if not ch.isalpha()), len(after))
    return after[:end].casefold() in _ELISIONS


def _opens(text: str, index: int) -> bool:
    return (
        text[index] in _OPEN
        and (index == 0 or not text[index - 1].isalnum())
        and index + 1 < len(text)
        and not text[index + 1].isspace()
        and not _elision(text, index)
    )


class Quotations:
    """State for adjacent segments of one paragraph. A new paragraph gets a new scanner."""

    def __init__(self) -> None:
        self._closers: list[str] = []
        self._quote: int | None = None
        self._next = 0

    def next_quote(self) -> int:
        quote = self._next
        self._next += 1
        return quote

    def _closes(self, text: str, index: int) -> bool:
        char = text[index]
        return (
            char == self._closers[-1]
            and not _apostrophe(text, index)
            # Straight delimiters can be nested in fiction with a space before the inner opener.
            and (char not in ('"', "'") or not _opens(text, index))
        )

    def scan(self, text: str) -> list[Span]:
        spans: list[Span] = []
        start = 0
        for index, char in enumerate(text):
            if self._closers and self._closes(text, index):
                self._closers.pop()
                if not self._closers:
                    append_span(spans, text, start, index, self._quote, closed=True)
                    self._quote = None
                    start = index + 1
                continue
            if not _opens(text, index) or len(self._closers) >= _MAX_NESTING:
                continue
            if not self._closers:
                append_span(spans, text, start, index)
                self._quote = self.next_quote()
                start = index + 1
            self._closers.append(_OPEN[char])
        append_span(spans, text, start, len(text), self._quote)
        return spans
