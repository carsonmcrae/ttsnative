# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Read and write portable external manuscript snapshots.

Scope: The versioned ZIP manifest, readable chapters, integrity checks and atomic publication.
Does NOT belong: Scheduling, retention decisions or database writes.
"""

from __future__ import annotations

import hashlib
import json
import os
import zipfile
import zlib
from datetime import UTC, datetime
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Annotated, Final, Literal

from pydantic import AwareDatetime, ConfigDict, Field

from ltts.common import MB, ApiModel, ensure_free_space, new_id
from ltts.errors import ConflictError
from ltts.manuscript_models import ChapterId, Manuscript, ManuscriptChapter, Title, count_manuscript_words

EXTENSION = ".ttsnative-manuscript.zip"
FORMAT: Final = "ttsnative.manuscript/1"
_MAX_MANIFEST = 150_000
_MAX_README = 120_000
_MANIFEST = "manifest.json"
_README = "Read me.md"
_CHAPTER_BYTES = 800_000
MAX_ARCHIVE_BYTES = _CHAPTER_BYTES * 120 + 2 * MB
_ISSUES = (OSError, ValueError, EOFError, RuntimeError, NotImplementedError, zipfile.BadZipFile, zlib.error)
Sha256 = Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]


class ChapterRecord(ApiModel):
    model_config = ConfigDict(extra="forbid")

    id: ChapterId
    title: Title
    sha256: Sha256


class SnapshotManifest(ApiModel):
    model_config = ConfigDict(extra="forbid")

    format: Literal["ttsnative.manuscript/1"]
    id: ChapterId
    manuscript_id: ChapterId
    title: Title
    author: str = Field(max_length=180)
    revision: int = Field(ge=1, le=(1 << 63) - 2)
    saved_at: str = Field(min_length=1, max_length=64)
    backed_up_at: AwareDatetime
    created_at: str = Field(min_length=1, max_length=64)
    created_at_inferred: bool
    word_count: int = Field(ge=0)
    manual: bool
    chapters: list[ChapterRecord] = Field(min_length=1, max_length=120)


def _name(index: int) -> str:
    return f"Chapters/{index:03}.md"


def _chapter_bytes(chapter: ManuscriptChapter) -> bytes:
    return f"# {chapter.title}\n\n{chapter.text}".encode()


def _readme(item: Manuscript) -> bytes:
    contents = "\n".join(f"- [{chapter.title}](<{_name(index)}>)" for index, chapter in enumerate(item.chapters, 1))
    return f"# {item.title}\n\n{item.author}\n\n{contents}\n".encode()


def _invalid() -> ConflictError:
    return ConflictError("This manuscript backup is incomplete or damaged.", code="manuscript_backup_invalid")


def _read_info(archive: zipfile.ZipFile) -> SnapshotManifest:
    if len(archive.infolist()) > 122:
        raise _invalid()
    raw = json.loads(_read(archive, _MANIFEST, _MAX_MANIFEST))
    # Old releases must fail safely before attempting a format-specific restore.
    if not isinstance(raw, dict) or "format" not in raw:
        raise _invalid()
    if raw["format"] != FORMAT:
        raise ConflictError(
            "This manuscript backup needs a compatible version of TTSNative.", code="manuscript_backup_format"
        )
    manifest = SnapshotManifest.model_validate(raw)
    expected = {_MANIFEST, _README, *(_name(index) for index in range(1, len(manifest.chapters) + 1))}
    if len(expected) != len(archive.infolist()) or expected != set(archive.namelist()):
        raise _invalid()
    if len({chapter.id for chapter in manifest.chapters}) != len(manifest.chapters):
        raise _invalid()
    return manifest


def _read(archive: zipfile.ZipFile, name: str, maximum: int) -> bytes:
    try:
        member = archive.getinfo(name)
    except KeyError as exc:
        raise _invalid() from exc
    if member.file_size > maximum or member.flag_bits & 1:
        raise _invalid()
    return archive.read(member)


def inspect_snapshot(path: Path) -> SnapshotManifest:
    try:
        if path.stat().st_size > MAX_ARCHIVE_BYTES:
            raise _invalid()
        with zipfile.ZipFile(path) as archive:
            return _read_info(archive)
    except _ISSUES as exc:
        raise _invalid() from exc


def restore_snapshot(path: Path, max_text_chars: int) -> tuple[SnapshotManifest, Manuscript]:
    manifest, chapters = _verified_chapters(path, max_text_chars)
    item = Manuscript(
        id=manifest.manuscript_id,
        title=manifest.title,
        author=manifest.author,
        revision=manifest.revision,
        updated_at=manifest.saved_at,
        created_at=manifest.created_at,
        created_at_inferred=manifest.created_at_inferred,
        word_count=count_manuscript_words(chapters),
        chapter_count=len(chapters),
        chapters=chapters,
    )
    return manifest, item


def verify_snapshot(path: Path, max_text_chars: int) -> SnapshotManifest:
    return _verified_chapters(path, max_text_chars)[0]


def _verified_chapters(path: Path, max_text_chars: int) -> tuple[SnapshotManifest, list[ManuscriptChapter]]:
    try:
        if path.stat().st_size > MAX_ARCHIVE_BYTES:
            raise _invalid()
        with zipfile.ZipFile(path) as archive:
            manifest = _read_info(archive)
            chapters = _read_chapters(archive, manifest, max_text_chars)
    except _ISSUES as exc:
        raise _invalid() from exc
    return manifest, chapters


def _read_chapters(
    archive: zipfile.ZipFile,
    manifest: SnapshotManifest,
    max_text_chars: int,
) -> list[ManuscriptChapter]:
    _read(archive, _README, _MAX_README)
    chapters = []
    for index, record in enumerate(manifest.chapters, 1):
        data = _read(archive, _name(index), _CHAPTER_BYTES + 725)
        if hashlib.sha256(data).hexdigest() != record.sha256:
            raise _invalid()
        heading = f"# {record.title}\n\n".encode()
        if not data.startswith(heading):
            raise _invalid()
        text = data[len(heading) :].decode()
        max_text_chars -= len(text)
        if max_text_chars < 0:
            raise ConflictError("This manuscript exceeds this library’s text limit.", code="manuscript_text_limit")
        chapters.append(ManuscriptChapter(id=record.id, title=record.title, text=text))
    return chapters


def write_snapshot(folder: Path, item: Manuscript, *, manual: bool, reserve_mb: int) -> SnapshotManifest:
    manifest = SnapshotManifest(
        format=FORMAT,
        id=new_id(),
        manuscript_id=item.id,
        title=item.title,
        author=item.author,
        revision=item.revision,
        saved_at=item.updated_at,
        backed_up_at=datetime.now(UTC),
        created_at=item.created_at,
        created_at_inferred=item.created_at_inferred,
        word_count=item.word_count,
        manual=manual,
        chapters=[
            ChapterRecord(
                id=chapter.id, title=chapter.title, sha256=hashlib.sha256(_chapter_bytes(chapter)).hexdigest()
            )
            for chapter in item.chapters
        ],
    )
    ensure_free_space(folder, sum(4 * len(chapter.text) for chapter in item.chapters) + 300_000, reserve_mb)
    with NamedTemporaryFile(dir=folder, prefix=".writing-", suffix=".tmp", delete=False) as stream:
        staged = Path(stream.name)
        try:
            with zipfile.ZipFile(stream, "w", zipfile.ZIP_DEFLATED, compresslevel=3) as archive:
                archive.writestr(_MANIFEST, manifest.model_dump_json())
                archive.writestr(_README, _readme(item))
                for index, chapter in enumerate(item.chapters, 1):
                    archive.writestr(_name(index), _chapter_bytes(chapter))
            stream.flush()
            os.fsync(stream.fileno())
        except BaseException:
            stream.close()
            staged.unlink(missing_ok=True)
            raise
    try:
        verify_snapshot(staged, _CHAPTER_BYTES * 120)
        staged.replace(folder / f"{manifest.id}{EXTENSION}")
    finally:
        staged.unlink(missing_ok=True)
    return manifest
