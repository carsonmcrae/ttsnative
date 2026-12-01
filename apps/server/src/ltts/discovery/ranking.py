# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Rank human-readable names and tokenize plain-language searches.

Scope: Unicode normalization, prefix and single-typo matching, and safe FTS expressions.
Does NOT belong: Fetching application records or validating HTTP input.
"""

from __future__ import annotations

import re
import unicodedata

_WORD = re.compile(r"[^\W_]+", re.UNICODE)
MAX_QUERY_LENGTH = 120
MAX_WORDS = 12
MIN_TEXT_PREFIX = 3
LABEL_LIMIT = 200
RANK_LIMIT = 2000


def _fold(value: str) -> str:
    return "".join(char for char in unicodedata.normalize("NFD", value.casefold()) if not unicodedata.combining(char))


def words(value: str) -> tuple[str, ...]:
    return tuple(_WORD.findall(_fold(value)))


def matching_offset(value: str, tokens: tuple[str, ...]) -> int:
    for match in _WORD.finditer(value):
        term = _fold(match[0])
        if any(token in term for token in tokens):
            return match.start()
    return 0


def content_query(query: str) -> str | None:
    # Let SQLite case-fold the original spelling, especially characters such as German ß.
    tokens = _WORD.findall(unicodedata.normalize("NFC", query))[:MAX_WORDS]
    if not any(len(token) >= MIN_TEXT_PREFIX for token in tokens):
        return None
    # The quoted terms contain only letters and numbers, never raw FTS syntax. Only the last
    # word may be incomplete as it is the term a user is likely to still be entering.
    terms = [f'"{token}"' for token in tokens]
    if len(tokens[-1]) >= MIN_TEXT_PREFIX:
        terms[-1] += "*"
    return " AND ".join(terms)


def _one_typo(left: str, right: str) -> bool:
    size = len(left) - len(right)
    if abs(size) > 1:
        return False
    if size < 0:
        left, right = right, left
    first = next((i for i, (a, b) in enumerate(zip(left, right, strict=False)) if a != b), len(right))
    if size:
        return left[first + 1 :] == right[first:]
    return left[first + 1 :] == right[first + 1 :] or (
        left[first : first + 2] == right[first : first + 2][::-1] and left[first + 2 :] == right[first + 2 :]
    )


def rank(tokens: tuple[str, ...], label: str) -> int:
    """0 exact, 1 prefix, 2 all words, 3 a one-letter typo, -1 unrelated."""
    terms = words(label[:RANK_LIMIT])
    query = " ".join(tokens)
    normalized = " ".join(terms)
    if query == normalized:
        return 0
    if normalized.startswith(query):
        return 1
    if all(any(token in term for term in terms) for token in tokens):
        return 2
    if all(any(token in term or (len(token) >= 4 and _one_typo(token, term)) for term in terms) for token in tokens):
        return 3
    return -1
