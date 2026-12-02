# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Find reliable book title candidates before presenting an assistant action.

Scope: Exact titles, strong partial titles, and a single plausible typo using the app ranker.
Does NOT belong: Fetching books or granting permission to open them.
"""

from __future__ import annotations

from typing import Any
from unicodedata import normalize

from ltts.discovery.ranking import MAX_WORDS, rank, words

BOOK_RESULT_TITLE_LIMIT = 180


def title_key(text: str) -> str:
    return " ".join(normalize("NFKC", text).replace("’", "'").split()).casefold()


def _matches_word(token: str, terms: tuple[str, ...]) -> bool:
    return token in terms or (len(token) >= 4 and any(term.startswith(token) for term in terms))


def _plausible_typo(tokens: tuple[str, ...], terms: tuple[str, ...]) -> bool:
    if len(tokens) == 1:
        [token] = tokens
        return len(token) >= 6 and any(term.startswith(token[0]) and rank(tokens, term) == 3 for term in terms)
    direct = [token for token in tokens if _matches_word(token, terms)]
    return len(direct) == len(tokens) - 1 and any(len(token) >= 4 for token in direct)


def title_candidates(query: str, entries: list[tuple[str, dict[str, Any]]]) -> list[dict[str, Any]]:
    """Prefer exact titles, then retain every plausible near match so callers can detect ties."""
    key = title_key(query)
    exact = [item for label, item in entries if title_key(label) == key]
    if exact:
        return exact
    tokens = words(query)
    if len(tokens) > MAX_WORDS or not any(len(token) >= 4 for token in tokens):
        return []

    direct: list[tuple[int, str, dict[str, Any]]] = []
    typos: list[tuple[int, str, dict[str, Any]]] = []
    for label, item in entries:
        score = rank(tokens, label)
        if score < 0:
            continue
        terms = words(label)
        if score < 3 and all(_matches_word(token, terms) for token in tokens):
            direct.append((score, label, item))
        elif score == 3 and _plausible_typo(tokens, terms):
            typos.append((score, label, item))
    return [item for _, _, item in sorted(direct or typos, key=lambda row: (row[0], title_key(row[1])))]
