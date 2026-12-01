# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Keep document-scoped alternate character names explicit and unambiguous.

Scope: Validation, normalization and storage of aliases. A saved cast may reuse them in another book.
Does NOT belong: Recognizing quoted speech, changing source text, or assigning a voice.
"""

from __future__ import annotations

import sqlite3
import unicodedata
from collections.abc import Mapping
from typing import Annotated

from pydantic import AfterValidator, Field

from ltts.common import ApiModel
from ltts.documents.dialogue_grammar import alias_key
from ltts.errors import ConflictError

NAME_LIMIT = 60
MAX_ALIASES = 128


def clean_name(value: str) -> str:
    clean = " ".join(unicodedata.normalize("NFC", value).split())
    if not clean or not any(character.isalpha() for character in clean):
        raise ValueError("Enter a name or title.")
    return clean


Name = Annotated[str, Field(min_length=1, max_length=NAME_LIMIT), AfterValidator(clean_name)]


class CharacterAliasesUpdate(ApiModel):
    name: Name
    aliases: list[Name] = Field(max_length=12)


def read_aliases(conn: sqlite3.Connection, document_id: str) -> dict[str, str]:
    rows = conn.execute(
        "SELECT alias, name FROM character_aliases WHERE document_id = ? ORDER BY alias_key", (document_id,)
    )
    return {row["alias"]: row["name"] for row in rows}


def replace_aliases(conn: sqlite3.Connection, document_id: str, update: CharacterAliasesUpdate) -> None:
    current = read_aliases(conn, document_id)
    others = {alias_key(alias): owner for alias, owner in current.items() if owner != update.name}
    requested = {alias_key(alias): alias for alias in update.aliases}
    if len(requested) != len(update.aliases):
        raise ConflictError("Enter each alias once.", code="alias_duplicate")
    if alias_key(update.name) in requested:
        raise ConflictError("An alias must differ from the character's name.", code="alias_matches_name")
    if conflict := (requested.keys() & others.keys()):
        reserved = min(conflict)
        raise ConflictError(f"That alias belongs to {others[reserved]}.", code="alias_in_use")
    if len(others) + len(requested) > MAX_ALIASES:
        raise ConflictError(f"A book can have up to {MAX_ALIASES} aliases.", code="alias_limit")

    conn.execute("DELETE FROM character_aliases WHERE document_id = ? AND name = ?", (document_id, update.name))
    conn.executemany(
        "INSERT INTO character_aliases (document_id, alias_key, alias, name) VALUES (?, ?, ?, ?)",
        [(document_id, key, alias, update.name) for key, alias in requested.items()],
    )


def merge_aliases(conn: sqlite3.Connection, document_id: str, incoming: Mapping[str, str]) -> None:
    """Reuse a series cast without replacing another character's existing alias."""
    current = read_aliases(conn, document_id)
    seen = {alias_key(alias) for alias in current}
    rows: list[tuple[str, str, str, str]] = []
    for alias, name in incoming.items():
        if len(current) + len(rows) >= MAX_ALIASES:
            break
        key = alias_key(alias)
        if key not in seen:
            rows.append((document_id, key, alias, name))
            seen.add(key)
    conn.executemany("INSERT INTO character_aliases (document_id, alias_key, alias, name) VALUES (?, ?, ?, ?)", rows)
