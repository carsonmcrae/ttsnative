# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Manage stable imported audio identities.

Scope: Canonical PCM copies, metadata and document assignments under the managed data root.
Does NOT belong: HTTP policy, binary audio validation or UI.
"""

from __future__ import annotations

import hashlib
import json
import re
import sqlite3
import stat
from contextlib import suppress
from pathlib import Path
from typing import Annotated, BinaryIO

from pydantic import ConfigDict, Field, StringConstraints, field_validator

from ltts.common import ApiModel, new_id, plain_text
from ltts.config import Settings
from ltts.db import Database
from ltts.errors import AppError, ConflictError, NotFoundError
from ltts.media_import_log import record_audio_import
from ltts.media_wav import MediaKind, WavInfo
from ltts.storage_files import linked, regular

_BEGIN_IMMEDIATE = "BEGIN IMMEDIATE"

type Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
type Tag = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=32)]
type MediaId = Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{32}$")]


class MediaOptions(ApiModel):
    model_config = ConfigDict(extra="forbid")
    name: Name
    tags: list[Tag] = Field(max_length=12)
    volume: int = Field(strict=True, ge=0, le=100)
    fade_ms: int = Field(strict=True, ge=0, le=5000)
    loop: bool = Field(strict=True)

    @field_validator("name")
    @classmethod
    def clean_name(cls, name: str) -> str:
        return checked_text(name)

    @field_validator("tags")
    @classmethod
    def clean_tags(cls, tags: list[str]) -> list[str]:
        return list(dict.fromkeys(checked_text(tag) for tag in tags))


def checked_text(value: str) -> str:
    if plain_text(value) != value or not value:
        raise ValueError("Use visible text for the name and tags.")
    return value


class MediaOut(MediaOptions):
    id: str
    kind: MediaKind
    revision: str
    size_bytes: int
    duration_seconds: float
    available: bool


class AssignmentIn(ApiModel):
    model_config = ConfigDict(extra="forbid")
    kind: MediaKind
    section_index: int | None = Field(ge=0, strict=True)
    media_id: MediaId | None


class AssignmentOut(ApiModel):
    section_index: int | None
    media: MediaOut


def managed_dir(settings: Settings, *parts: str) -> Path:
    root = settings.resolved_data_dir
    path = root
    for name in parts:
        path /= name
        try:
            path.mkdir(exist_ok=True)
            info = path.lstat()
        except OSError as exc:
            raise ConflictError("The imported media folder is unavailable.", code="media_storage_unavailable") from exc
        if linked(info) or not stat.S_ISDIR(info.st_mode):
            raise ConflictError("The imported media folder is unavailable.", code="media_storage_unavailable")
    return path


class MediaStore:
    def __init__(self, db: Database, root: Path):
        self.db = db
        self.root = root

    def path(self, digest: str) -> Path:
        if not re.fullmatch(r"[0-9a-f]{64}", digest):
            raise ConflictError("The stored audio identity is invalid.", code="invalid_media_identity")
        return self.root / (digest + ".wav")

    def _out(self, row: sqlite3.Row) -> MediaOut:
        info = regular(self.path(row["digest"]), self.root.parent.parent)
        return MediaOut(
            id=row["id"],
            kind=row["kind"],
            name=row["name"],
            tags=json.loads(row["tags_json"]),
            volume=row["volume"],
            fade_ms=row["fade_ms"],
            loop=bool(row["loop"]),
            revision=row["digest"],
            duration_seconds=row["duration_seconds"],
            size_bytes=row["size_bytes"],
            available=info is not None and info.st_size == row["size_bytes"],
        )

    def list_items(self) -> list[MediaOut]:
        with self.db.connect() as conn:
            return [
                self._out(row) for row in conn.execute("SELECT * FROM imported_media ORDER BY name COLLATE NOCASE,id")
            ]

    @staticmethod
    def _row(conn: sqlite3.Connection, item: str) -> sqlite3.Row:
        row: sqlite3.Row | None = conn.execute("SELECT * FROM imported_media WHERE id=?", (item,)).fetchone()
        if not row:
            raise NotFoundError("This imported audio item no longer exists.")
        return row

    def get(self, item: str) -> MediaOut:
        with self.db.connect() as conn:
            return self._out(self._row(conn, item))

    def put_audio(self, path: Path, info: WavInfo, kind: MediaKind, name: str, existing: str | None) -> MediaOut:
        item = existing or new_id()
        with self.db.connect() as conn:
            conn.execute(_BEGIN_IMMEDIATE)
            old = self._row(conn, item)["digest"] if existing else None
            target = self.path(info.digest)
            # A new copy replaces a missing or damaged file; atomic rename never follows the leaf.
            intact = False
            if regular(target, self.root.parent.parent):
                with target.open("rb") as saved:
                    intact = hashlib.file_digest(saved, "sha256").hexdigest() == info.digest
            if not intact:
                path.replace(target)
            if existing:
                conn.execute(
                    "UPDATE imported_media SET digest=?, size_bytes=?, duration_seconds=? WHERE id=?",
                    (info.digest, info.size, info.seconds, item),
                )
            else:
                conn.execute(
                    "INSERT INTO imported_media (id,kind,name,loop,digest,size_bytes,duration_seconds) "
                    "VALUES (?,?,?,?,?,?,?)",
                    (item, kind, name, kind == "music", info.digest, info.size, info.seconds),
                )
            result = self._out(self._row(conn, item))
            record_audio_import(conn, result.kind, info.size, replaced=existing is not None)
        if old and old != info.digest:
            self.collect(old)
        return result

    def collect(self, digest: str) -> None:
        """Serialize reclamation with installs. On Windows a reader may hold the file until playback finishes."""
        with self.db.connect() as conn:
            conn.execute(_BEGIN_IMMEDIATE)
            if not conn.execute("SELECT 1 FROM imported_media WHERE digest=?", (digest,)).fetchone():
                path = self.path(digest)
                if regular(path, self.root.parent.parent):
                    # On Windows the last reader retries when it closes the file.
                    with suppress(PermissionError):
                        path.unlink()

    def edit(self, item: str, options: MediaOptions) -> MediaOut:
        with self.db.connect() as conn:
            conn.execute(
                "UPDATE imported_media SET name=?,tags_json=?,volume=?,fade_ms=?,loop=? WHERE id=?",
                (options.name, json.dumps(options.tags), options.volume, options.fade_ms, options.loop, item),
            )
            return self._out(self._row(conn, item))

    def remove(self, item: str) -> None:
        with self.db.connect() as conn:
            conn.execute(_BEGIN_IMMEDIATE)
            digest = self._row(conn, item)["digest"]
            conn.execute("DELETE FROM imported_media WHERE id=?", (item,))
        self.collect(digest)

    @staticmethod
    def _document(conn: sqlite3.Connection, doc: str) -> None:
        if not conn.execute("SELECT 1 FROM documents WHERE id=?", (doc,)).fetchone():
            raise NotFoundError("This document no longer exists.")

    def assignments(self, doc: str) -> list[AssignmentOut]:
        with self.db.connect() as conn:
            self._document(conn, doc)
            return [
                AssignmentOut(
                    section_index=None if row["section_idx"] == -1 else row["section_idx"], media=self._out(row)
                )
                for row in conn.execute(
                    "SELECT m.*,a.section_idx FROM media_assignments a JOIN imported_media m "
                    "ON m.id=a.media_id WHERE document_id=? ORDER BY a.section_idx,a.kind",
                    (doc,),
                )
            ]

    def assign(self, doc: str, body: AssignmentIn) -> list[AssignmentOut]:
        section = -1 if body.section_index is None else body.section_index
        with self.db.connect() as conn:
            conn.execute(_BEGIN_IMMEDIATE)
            self._document(conn, doc)
            if (
                section != -1
                and not conn.execute(
                    "SELECT 1 FROM segments WHERE document_id=? AND section_idx=? LIMIT 1", (doc, section)
                ).fetchone()
            ):
                raise NotFoundError("Choose a section in this document.")
            if body.media_id:
                if self._row(conn, body.media_id)["kind"] != body.kind:
                    raise AppError("Choose an imported item from this mixer channel.")
                conn.execute(
                    "INSERT INTO media_assignments VALUES (?,?,?,?) ON CONFLICT(document_id,section_idx,kind) "
                    "DO UPDATE SET media_id=excluded.media_id",
                    (doc, section, body.kind, body.media_id),
                )
            else:
                conn.execute(
                    "DELETE FROM media_assignments WHERE document_id=? AND section_idx=? AND kind=?",
                    (doc, section, body.kind),
                )
        return self.assignments(doc)

    def open_audio(self, item: str, document: str | None) -> tuple[BinaryIO, int, str]:
        with self.db.connect() as conn:
            conn.execute(_BEGIN_IMMEDIATE)
            if (
                document is not None
                and not conn.execute(
                    "SELECT 1 FROM media_assignments WHERE document_id=? AND media_id=?", (document, item)
                ).fetchone()
            ):
                raise NotFoundError("This audio is not assigned to this document.")
            row = self._row(conn, item)
            if not self._out(row).available:
                raise NotFoundError("The managed copy is missing or damaged. Replace it in Music & sound effects.")
            return self.path(row["digest"]).open("rb"), row["size_bytes"], row["digest"]
