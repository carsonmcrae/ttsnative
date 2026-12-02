# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Inspect regular files inside trusted roots.

Scope: Check each ancestor, skip linked entries and collect traversal errors.
Does NOT belong: File removal, storage totals or presentation.
"""

from __future__ import annotations

import os
import stat
from collections.abc import Iterator
from pathlib import Path


def linked(info: os.stat_result) -> bool:
    return stat.S_ISLNK(info.st_mode) or bool(
        getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
    )


def regular(path: Path, root: Path) -> os.stat_result | None:
    """Check each directory on the way down from the trusted application boundary."""
    if not path.is_relative_to(root) or ".." in path.relative_to(root).parts:
        return None
    try:
        for folder in (root, *(root / p for p in reversed(path.relative_to(root).parents) if p.parts)):
            info = folder.lstat()
            if linked(info) or not stat.S_ISDIR(info.st_mode):
                return None
        info = path.lstat()
    except FileNotFoundError:
        return None
    return info if stat.S_ISREG(info.st_mode) and not linked(info) else None


def _reachable(root: Path, errors: list[Path]) -> bool:
    try:
        return not any(linked(parent.lstat()) for parent in reversed(root.absolute().parents))
    except FileNotFoundError:
        return False
    except OSError:
        errors.append(root)
        return False


def files_under(root: Path, skipped: set[Path], errors: list[Path]) -> Iterator[tuple[Path, os.stat_result]]:
    if not _reachable(root, errors):
        return
    pending = [root]
    while pending:
        path = pending.pop()
        if path in skipped:
            continue
        try:
            info = path.lstat()
            if linked(info):
                continue
            if stat.S_ISDIR(info.st_mode):
                pending.extend(path.iterdir())
            elif stat.S_ISREG(info.st_mode):
                yield path, info
        except FileNotFoundError:
            continue
        except OSError:
            errors.append(path)
