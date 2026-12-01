# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Keep a bounded record of accepted audio uploads on the host.

Scope: Time, media kind and managed size in the same transaction as each import.
Does NOT belong: Original filenames, source paths or upload diagnostics.
"""

from __future__ import annotations

import sqlite3
from datetime import UTC, datetime
from typing import Literal

from pydantic import TypeAdapter

from ltts.common import ApiModel
from ltts.media_wav import MediaKind

_KEY = "storage/audio-imports"
_LIMIT = 50


class AudioImportEvent(ApiModel):
    occurred_at: datetime
    kind: MediaKind
    action: Literal["imported", "replaced"]
    size_bytes: int


_ENTRIES = TypeAdapter(list[AudioImportEvent])


def list_audio_imports(conn: sqlite3.Connection) -> list[AudioImportEvent]:
    row = conn.execute("SELECT value_json FROM preferences WHERE key=?", (_KEY,)).fetchone()
    return _ENTRIES.validate_json(row[0]) if row is not None else []


def record_audio_import(conn: sqlite3.Connection, kind: MediaKind, size: int, *, replaced: bool) -> None:
    event = AudioImportEvent(
        occurred_at=datetime.now(UTC), kind=kind, action="replaced" if replaced else "imported", size_bytes=size
    )
    entries = [event, *list_audio_imports(conn)[: _LIMIT - 1]]
    conn.execute("INSERT OR REPLACE INTO preferences VALUES (?, ?)", (_KEY, _ENTRIES.dump_json(entries).decode()))
