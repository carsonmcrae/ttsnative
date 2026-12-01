# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Preserve and verify the current SQLite library before a schema upgrade.

Scope: A same-account, local online backup, restore rehearsal, manifest and atomic migration.
Does NOT belong: Portable backup archives, external media or overwriting a running library.
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import sqlite3
from collections.abc import Iterator
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

from ltts.errors import ConflictError, InsufficientStorageError
from ltts.storage_files import linked

DATABASE = "ltts.sqlite3"


def digest(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def _validate(conn: sqlite3.Connection) -> None:
    if (
        conn.execute("PRAGMA integrity_check").fetchall() != [("ok",)]
        or conn.execute("PRAGMA foreign_key_check").fetchone()
    ):
        raise ConflictError(
            "Library integrity checks failed. Keep the original and its checkpoints.", code="library_integrity"
        )


def _read_only(path: Path) -> sqlite3.Connection:
    return sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)


def check_copy(path: Path, version: int) -> None:
    with closing(_read_only(path)) as db:
        _validate(db)
        if db.execute("PRAGMA user_version").fetchone()[0] != version:
            raise ConflictError("The checkpoint has an unexpected schema version.", code="checkpoint_version")


def _durable(path: Path) -> None:
    with path.open("rb+") as stream:
        os.fsync(stream.fileno())


def _free_space(path: Path, needed: int) -> None:
    if shutil.disk_usage(path).free < needed:
        raise InsufficientStorageError("Free space on the library drive and restart to create the upgrade checkpoint.")


def checkpoint(path: Path, version: int, target_version: int) -> Path:
    """The migration caller holds a reserved writer lock. A separate reader can copy committed WAL pages."""
    root = path.parent / "recovery"
    root.mkdir(exist_ok=True, mode=0o700)
    if root.resolve() != path.parent.resolve() / "recovery" or linked(root.lstat()):
        raise ConflictError("Move the redirected recovery folder before upgrading.", code="checkpoint_redirected")
    with TemporaryDirectory(dir=root, prefix=".preparing-") as staging, closing(_read_only(path)) as source:
        folder = Path(staging) / "checkpoint"
        folder.mkdir(mode=0o700)
        size = source.execute("PRAGMA page_count").fetchone()[0] * source.execute("PRAGMA page_size").fetchone()[0]
        _free_space(root, size * 3 + 1024 * 1024)
        db_file = folder / DATABASE
        with closing(sqlite3.connect(db_file)) as snapshot:
            source.backup(snapshot)
            snapshot.execute("PRAGMA journal_mode = DELETE")
        _durable(db_file)
        checksum = digest(db_file)
        rehearsal = Path(staging) / "restored.sqlite3"
        shutil.copyfile(db_file, rehearsal)
        if digest(rehearsal) != checksum:
            raise ConflictError("The restored checkpoint did not match its checksum.", code="checkpoint_checksum")
        check_copy(rehearsal, version)
        manifest = folder / "manifest.json"
        manifest.write_text(
            json.dumps(
                {
                    "format": 1,
                    "scope": "local-database",
                    "createdAt": datetime.now(UTC).isoformat(),
                    "sourceSchema": version,
                    "targetSchema": target_version,
                    "sha256": checksum,
                    "size": db_file.stat().st_size,
                },
                indent=2,
            ),
            encoding="utf-8",
        )
        _durable(manifest)
        return folder.rename(root / f"schema-{version}-{uuid4().hex}")


def _statements(script: str) -> Iterator[str]:
    """Keep trigger bodies together; executescript would implicitly commit the open transaction."""
    statement = ""
    for fragment in script.split(";"):
        statement += fragment + ";"
        if sqlite3.complete_statement(statement):
            yield statement
            statement = ""


def migrate(path: Path, scripts: tuple[str, ...]) -> None:
    with closing(sqlite3.connect(path, isolation_level=None)) as conn:
        # Reject a newer library before changing even its journal mode.
        _supported(conn, len(scripts))
        conn.execute("PRAGMA journal_mode = WAL")
        conn.execute("BEGIN IMMEDIATE")
        version = _supported(conn, len(scripts))
        if version == len(scripts):
            return
        if version:
            checkpoint(path, version, len(scripts))
        elif conn.execute("SELECT 1 FROM sqlite_schema LIMIT 1").fetchone():
            raise ConflictError(
                "The existing library has no schema version. Preserve it for recovery.", code="unknown_schema"
            )
        # The preflight and post-migration foreign_key_check cover all declared relationships.
        for script in scripts[version:]:
            for statement in _statements(script):
                conn.execute(statement)
        conn.execute(f"PRAGMA user_version = {len(scripts)}")
        _validate(conn)
        conn.commit()


def _supported(conn: sqlite3.Connection, latest: int) -> int:
    version = int(conn.execute("PRAGMA user_version").fetchone()[0])
    if not 0 <= version <= latest:
        raise ConflictError(
            "Open this library with a compatible TTSNative version.", code="unsupported_library_version"
        )
    return version
