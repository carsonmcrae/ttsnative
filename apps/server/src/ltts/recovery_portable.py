# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Portable, credential-free backups of the reading library and its owned files.

Scope: A stable SQLite snapshot, opt-in exports, per-file checksums, a strict portable path
allowlist and verification before any separate restored library becomes visible.
Does NOT belong: Replacing a live library, transmitting backups or taking a backup of a browser profile.
"""

from __future__ import annotations

import errno
import hashlib
import os
import re
import sqlite3
import stat
import unicodedata
from collections.abc import Iterator
from contextlib import closing, contextmanager, nullcontext
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory
from typing import Literal
from uuid import uuid4
from zipfile import ZIP_STORED, BadZipFile, ZipFile

from pydantic import ConfigDict, Field, ValidationError

from ltts.common import ApiModel, ensure_free_space
from ltts.db import MIGRATIONS
from ltts.errors import ConflictError, InsufficientStorageError
from ltts.jobs import VOICE_DESIGN_JOB
from ltts.recovery_sqlite import DATABASE, check_copy

Scope = Literal["essential", "complete"]
MANIFEST = "manifest.json"
ROOTS = ("covers", "voices", "media/imports", "included-books")
MAX_ENTRIES = 100_000
MAX_MANIFEST = 32 * 1024 * 1024
BLOCK = 1024 * 1024
_WINDOWS = os.name == "nt"
_SAFE = re.compile(r"[A-Za-z0-9_. -]{1,180}")
_RESERVED = re.compile(r"(?i)(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?")


class BackupFile(ApiModel):
    model_config = ConfigDict(extra="forbid")
    path: str = Field(max_length=600)
    bytes: int = Field(ge=0)
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")


class PortableManifest(ApiModel):
    model_config = ConfigDict(extra="forbid")
    format: Literal[1]
    scope: Scope
    schema_version: int = Field(ge=1)
    created_at: datetime
    files: list[BackupFile] = Field(min_length=1, max_length=MAX_ENTRIES)


def _invalid(message: str = "This portable backup is damaged or has unsupported contents.") -> ConflictError:
    return ConflictError(message, code="invalid_portable_backup")


def _roots(scope: Scope) -> tuple[str, ...]:
    return (*ROOTS, "exports") if scope == "complete" else ROOTS


def _name(name: str, scope: Scope) -> PurePosixPath:
    parts = name.split("/")
    if any(
        not _SAFE.fullmatch(part) or part in (".", "..") or part[-1:] in (" ", ".") or _RESERVED.fullmatch(part)
        for part in parts
    ):
        raise _invalid()
    if name != DATABASE and not any(name.startswith(prefix + "/") for prefix in _roots(scope)):
        raise _invalid()
    return PurePosixPath(name)


def _regular(path: Path) -> os.stat_result:
    entry = path.lstat()
    if getattr(entry, "st_file_attributes", 0) & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 1024):
        raise _invalid("A linked library item must be moved into the data folder before backup.")
    if not stat.S_ISREG(entry.st_mode) and not stat.S_ISDIR(entry.st_mode):
        raise _invalid("A linked or unsupported library item cannot be included in a backup.")
    return entry


def _files(folder: Path) -> Iterator[Path]:
    info = _regular(folder)
    if stat.S_ISDIR(info.st_mode):
        for item in sorted(folder.iterdir()):
            yield from _files(item)
    else:
        yield folder


def _fingerprint(path: Path) -> tuple[int, int, int, int]:
    info = _regular(path)
    return info.st_size, info.st_mtime_ns, info.st_dev, info.st_ino


def _inventory(root: Path, scope: Scope) -> dict[str, tuple[int, int, int, int]]:
    inventory = {}
    for name in _roots(scope):
        folder = root / name
        if folder.parent != root and (folder.parent.exists() or folder.parent.is_symlink()):
            _regular(folder.parent)
        if not folder.exists() and not folder.is_symlink():
            continue
        for item in _files(folder):
            relative = item.relative_to(root).as_posix()
            _name(relative, scope)
            inventory[relative] = _fingerprint(item)
    if len(inventory) >= MAX_ENTRIES:
        raise _invalid("This library contains too many files for one portable backup.")
    return inventory


def _snapshot(source: sqlite3.Connection, target: Path, scope: Scope) -> int:
    version = int(source.execute("PRAGMA user_version").fetchone()[0])
    if not 1 <= version <= len(MIGRATIONS):
        raise _invalid("The library schema cannot be exported by this version of TTSNative.")
    with closing(sqlite3.connect(target)) as copy:
        source.backup(copy)
        copy.execute("PRAGMA journal_mode=DELETE")
        tables = {row[0] for row in copy.execute("SELECT name FROM sqlite_schema WHERE type='table'")}
        with copy:
            # Device credentials are re-created by the owner on the restored installation.
            copy.execute("DELETE FROM audio_cache")
            copy.execute(
                "DELETE FROM preferences WHERE key GLOB 'audio-cache-lease/*' OR key GLOB 'audio-cache-retired/*'"
            )
            if "lan_devices" in tables:
                copy.execute("DELETE FROM lan_devices")
            if "integrations" in tables:
                copy.execute("DELETE FROM integrations")
            copy.execute("DELETE FROM jobs WHERE kind = ?", (VOICE_DESIGN_JOB,))
            if scope == "essential":
                copy.execute("DELETE FROM jobs WHERE kind='export'")
        copy.execute("VACUUM")  # remove sensitive bytes from free pages as well as live rows
    check_copy(target, version)
    return version


def _archive_file(zipped: ZipFile, source: Path, name: str) -> BackupFile:
    checksum = hashlib.sha256()
    size = 0
    with source.open("rb") as left, zipped.open(name, "w", force_zip64=True) as right:
        while block := left.read(BLOCK):
            checksum.update(block)
            size += right.write(block)
    return BackupFile(path=name, bytes=size, sha256=checksum.hexdigest())


@contextmanager
def _stable_library_files() -> Iterator[None]:
    try:
        yield
    except FileNotFoundError as error:
        raise _invalid("A library file changed during backup. Try again when the library is idle.") from error


def create_archive(root: Path, destination: Path, scope: Scope, reserve_mb: int) -> PortableManifest:
    """Save a new archive. Busy or changing libraries fail closed and leave the original available."""
    if destination.exists() or destination.is_symlink():
        raise _invalid("Choose a new backup filename so an existing copy stays available.")
    _regular(root)
    database = root / DATABASE
    _regular(database)
    with (
        _stable_library_files(),
        TemporaryDirectory(dir=destination.parent, prefix=".backup-") as staging,
        closing(sqlite3.connect(f"{database.resolve().as_uri()}?mode=ro", uri=True)) as source,
    ):
        inventory = _inventory(root, scope)
        start = int(source.execute("PRAGMA data_version").fetchone()[0])
        if source.execute("SELECT 1 FROM jobs WHERE status IN ('queued','running') LIMIT 1").fetchone():
            raise _invalid("Pause exports and wait for voice or engine jobs to finish before backing up.")
        database_size = (
            source.execute("PRAGMA page_count").fetchone()[0] * source.execute("PRAGMA page_size").fetchone()[0]
        )
        ensure_free_space(destination.parent, database_size * 3 + sum(row[0] for row in inventory.values()), reserve_mb)
        workspace = Path(staging)
        snapshot = workspace / DATABASE
        version = _snapshot(source, snapshot, scope)
        archive = workspace / "backup.zip"
        with ZipFile(archive, "x", compression=ZIP_STORED) as zipped:
            entries = [_archive_file(zipped, snapshot, DATABASE)]
            for name, expected in inventory.items():
                file = root / name
                item = _archive_file(zipped, file, name)
                if item.bytes != expected[0] or _fingerprint(file) != expected:
                    raise _invalid("A library file changed during backup. Try again when the library is idle.")
                entries.append(item)
            manifest = PortableManifest(
                format=1, scope=scope, schema_version=version, created_at=datetime.now(UTC), files=entries
            )
            zipped.writestr(MANIFEST, manifest.model_dump_json(by_alias=True))
        if start != source.execute("PRAGMA data_version").fetchone()[0] or inventory != _inventory(root, scope):
            raise _invalid("The library changed during backup. Try again when the library is idle.")
        verified = verify_archive(archive)
        with archive.open("rb+") as stream:
            os.fsync(stream.fileno())
        # Hard-link publication is atomic and refuses to replace another backup at the chosen path.
        if _WINDOWS:
            archive.rename(destination)
        else:
            os.link(archive, destination)
        return verified


def _read_manifest(zipped: ZipFile) -> PortableManifest:
    entries = zipped.infolist()
    if not 2 <= len(entries) <= MAX_ENTRIES + 1:
        raise _invalid()
    try:
        if zipped.getinfo(MANIFEST).file_size > MAX_MANIFEST:
            raise _invalid()
        manifest = PortableManifest.model_validate_json(zipped.read(MANIFEST))
    except (KeyError, ValidationError) as error:
        raise _invalid() from error
    if manifest.schema_version > len(MIGRATIONS):
        raise _invalid("Open this backup with a compatible or newer TTSNative release.")
    names = set()
    for item in manifest.files:
        name = str(_name(item.path, manifest.scope))
        folded = unicodedata.normalize("NFC", name).casefold()
        if folded in names:
            raise _invalid()
        names.add(folded)
    wanted = {item.path: item.bytes for item in manifest.files} | {MANIFEST: zipped.getinfo(MANIFEST).file_size}
    if DATABASE not in wanted or len(wanted) != len(entries):
        raise _invalid()
    for archive_entry in entries:
        if (
            wanted.pop(archive_entry.filename, None) != archive_entry.file_size
            or archive_entry.is_dir()
            or archive_entry.compress_type != ZIP_STORED
            or archive_entry.flag_bits & 1
            or stat.S_ISLNK(archive_entry.external_attr >> 16)
        ):
            raise _invalid()
    return manifest


def _read_file(zipped: ZipFile, item: BackupFile, target: Path | None) -> None:
    checksum = hashlib.sha256()
    size = 0
    with zipped.open(item.path) as source, target.open("xb") if target else nullcontext() as output:
        while block := source.read(BLOCK):
            size += len(block)
            if size > item.bytes:
                raise _invalid()
            checksum.update(block)
            if output:
                output.write(block)
    if size != item.bytes or checksum.hexdigest() != item.sha256:
        raise _invalid()


def archive_manifest(path: Path) -> PortableManifest:
    """Read the source schema and member sizes without restoring private files."""
    try:
        with ZipFile(path) as zipped:
            return _read_manifest(zipped)
    except (BadZipFile, OSError, RuntimeError) as error:
        raise _invalid() from error


def _check_database(path: Path, version: int) -> None:
    check_copy(path, version)
    with closing(sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)) as conn:
        tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_schema WHERE type='table'")}
        if ("lan_devices" in tables and conn.execute("SELECT 1 FROM lan_devices LIMIT 1").fetchone()) or (
            "integrations" in tables and conn.execute("SELECT 1 FROM integrations LIMIT 1").fetchone()
        ):
            raise _invalid("The portable archive contains device credentials or integration configuration.")


def _staged_file(root: Path, item: BackupFile, scope: Scope) -> Path:
    """Resolve each checked archive name against the private, independently chosen staging root."""
    relative = _name(item.path, scope)
    target = root / relative
    resolved = target.resolve()
    if not resolved.is_relative_to(root) or resolved != target:
        raise _invalid("A restored file must stay within its staging directory.")
    parent = root
    for part in relative.parts[:-1]:
        parent /= part
        parent.mkdir(mode=0o700, exist_ok=True)
        _regular(parent)  # also reject Windows reparse points that resolve inside the directory
    return target


def verify_archive(path: Path, staging: Path | None = None) -> PortableManifest:
    """Verify bounds, names and byte hashes. Optional output must be a new app-owned staging directory."""
    try:
        with ZipFile(path) as zipped:
            manifest = _read_manifest(zipped)
            if staging:
                _regular(staging)
                staging = staging.resolve()
            for item in manifest.files:
                # Restore a verified database even in a verify-only run to validate actual SQLite access.
                if staging:
                    _read_file(zipped, item, _staged_file(staging, item, manifest.scope))
                elif item.path == DATABASE:
                    with TemporaryDirectory(prefix="ttsnative-verify-") as temporary:
                        target = Path(temporary) / DATABASE
                        _read_file(zipped, item, target)
                        _check_database(target, manifest.schema_version)
                else:
                    _read_file(zipped, item, None)
            if staging:
                _check_database(staging / DATABASE, manifest.schema_version)
            return manifest
    except (BadZipFile, OSError, sqlite3.DatabaseError, RuntimeError) as error:
        if (isinstance(error, OSError) and error.errno in (errno.ENOSPC, errno.EDQUOT)) or (
            isinstance(error, sqlite3.DatabaseError) and getattr(error, "sqlite_errorcode", None) == sqlite3.SQLITE_FULL
        ):
            raise InsufficientStorageError(
                "The disk filled while checking or restoring this backup. Free up space and try again."
            ) from error
        raise _invalid() from error


def restore_archive(path: Path, destination: Path, reserve_mb: int) -> Path:
    """Check a complete restore before publishing a new sibling library directory."""
    _regular(destination)
    manifest = archive_manifest(path)
    ensure_free_space(destination, sum(entry.bytes for entry in manifest.files), reserve_mb)
    with TemporaryDirectory(dir=destination, prefix=".restoring-portable-") as temporary:
        stage = Path(temporary) / "library"
        stage.mkdir(mode=0o700)
        verify_archive(path, stage)
        return stage.rename(destination / f"restored-{uuid4().hex}")
