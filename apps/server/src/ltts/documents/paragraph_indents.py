# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Keep display-only indentation on physical paragraphs throughout a text revision.

Scope: Carry, update, undo, and store per-paragraph indentation overrides.
Does NOT belong: Changing spoken delivery or rendering the reader.
"""

from __future__ import annotations

import json
import sqlite3
from collections.abc import Callable, Sequence

from ltts.documents.edit_models import Indentation
from ltts.errors import ConflictError

Indents = list[Indentation | None]
IndentPlan = Callable[[Indents, int], Indents]


def carry(prior: Indents, count: int) -> Indents:
    """Keep surviving paragraph positions. New split children inherit the last retained position."""
    return prior[:count] + ([prior[-1] if prior else None] * max(0, count - len(prior)))


def replace(prior: Indents, count: int, index: int, indentation: Indentation | None, *, changed: bool) -> Indents:
    """Replace or remove one paragraph, leaving any later siblings' settings in place."""
    children = count - len(prior) + 1
    inherited = indentation if changed else prior[index]
    return prior[:index] + [inherited] * children + prior[index + 1 :]


def undo(current: Indents, count: int, expected: str | None, replacement: str | None) -> Indents:
    if expected is None or replacement is None:
        return carry(current, count)
    before: Indents = json.loads(expected)
    after: Indents = json.loads(replacement)
    if before == current and len(after) == count:
        return after
    if len(before) == len(after) == len(current) == count:
        # Leave unrelated later formatting edits on siblings in place.
        updated = current.copy()
        for index, (previous, target) in enumerate(zip(before, after, strict=True)):
            if previous == target:
                continue
            if current[index] != previous:
                break
            updated[index] = target
        else:
            return updated
    raise ConflictError(
        "A later indentation change overlaps this edit. Undo that change first.", code="indentation_overlap"
    )


def write(
    conn: sqlite3.Connection, document: str, old_ids: Sequence[int], new_ids: Sequence[int], indents: Indents
) -> None:
    live = set(new_ids)
    conn.executemany(
        """DELETE FROM paragraph_indents WHERE document_id=? AND paragraph_idx=? AND (
               ? OR NOT EXISTS (
                   SELECT 1 FROM segments s WHERE s.document_id=paragraph_indents.document_id
                       AND s.paragraph_idx=paragraph_indents.paragraph_idx
               )
           )""",
        ((document, index, index in live) for index in live.union(old_ids)),
    )
    conn.executemany(
        "INSERT INTO paragraph_indents (document_id,paragraph_idx,indentation) VALUES (?,?,?)",
        (
            (document, index, indentation)
            for index, indentation in zip(new_ids, indents, strict=True)
            if indentation is not None
        ),
    )
