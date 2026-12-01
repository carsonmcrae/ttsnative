# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Exercise schema checkpoints and failed migrations using isolated, synthetic libraries.

Scope: Tagged SQL fingerprints, WAL content, restore rehearsal, failed writes, disk space and version guards.
Does NOT belong: Claims about installed releases or production user data.
"""

from __future__ import annotations

import hashlib
import json
import shutil
import sqlite3
import subprocess
import sys
from contextlib import closing
from pathlib import Path

import pytest

from ltts import recovery_sqlite as recovery
from ltts.db import MIGRATIONS
from ltts.errors import ConflictError, InsufficientStorageError

# Computed independently from git show vX.Y.Z:apps/server/src/ltts/db.py and its FTS migration.
PUBLISHED = {
    "2.0.0": (1, "19c7b7030dbe239c3adb6b02c28fa21a2a28cd6d077067d926e28a3bacf6de29"),
    "2.1.0": (16, "ef7d7129ce0bc03e2a037e0db6fc0a7a305957d58e5b2ada43fa0d47f2221017"),
    "2.2.0": (17, "76c31ad4dca9fa3d33d24e9efc9ba2da2bc11adaa3a5039eafb445c942c2722d"),
    "2.3.0": (17, "76c31ad4dca9fa3d33d24e9efc9ba2da2bc11adaa3a5039eafb445c942c2722d"),
    "2.4.0": (20, "a06c2a327791e83ee5ed780e2bdf8e3ca2bf0d7efaf5881df9d246ff0de8c25b"),
}
BASE = ("CREATE TABLE library(id INTEGER PRIMARY KEY, content TEXT);",)
LATER = "ALTER TABLE library ADD COLUMN revision INTEGER DEFAULT 1;"


@pytest.mark.parametrize(("version", "sha"), PUBLISHED.values(), ids=PUBLISHED)
def test_published_schema_identity_and_upgrade(tmp_path: Path, version: int, sha: str) -> None:
    released = MIGRATIONS[:version]
    assert hashlib.sha256(json.dumps(released).encode()).hexdigest() == sha
    path = tmp_path / recovery.DATABASE
    recovery.migrate(path, released)
    with closing(sqlite3.connect(path)) as db:
        db.execute("INSERT INTO preferences VALUES ('fixture', '1.25')")
        db.commit()
    recovery.migrate(path, MIGRATIONS)
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("SELECT * FROM preferences").fetchall() == [("fixture", "1.25")]
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
        assert db.execute("PRAGMA integrity_check").fetchone() == ("ok",)


def test_checkpoint_contains_committed_wal_and_is_left_intact(tmp_path: Path) -> None:
    path = tmp_path / recovery.DATABASE
    recovery.migrate(path, BASE)
    with closing(sqlite3.connect(path)) as writer:
        writer.execute("PRAGMA wal_autocheckpoint=0")
        writer.execute("INSERT INTO library VALUES(1, 'synthetic original')")
        writer.commit()
        assert Path(f"{path}-wal").stat().st_size
        recovery.migrate(path, (*BASE, LATER))
        writer.execute("UPDATE library SET content='new activity'")
        writer.commit()
    [folder] = list((tmp_path / "recovery").iterdir())
    manifest = json.loads((folder / "manifest.json").read_text())
    snapshot = folder / recovery.DATABASE
    assert manifest["sha256"] == recovery.digest(snapshot)
    assert (
        manifest["size"] == snapshot.stat().st_size and manifest["sourceSchema"] == 1 and manifest["targetSchema"] == 2
    )
    with closing(sqlite3.connect(snapshot)) as old:
        assert old.execute("SELECT * FROM library").fetchall() == [(1, "synthetic original")]
    recovery.migrate(path, (*BASE, LATER))
    with closing(sqlite3.connect(path)) as current:
        assert current.execute("SELECT * FROM library").fetchall() == [(1, "new activity", 1)]
    assert list(folder.parent.iterdir()) == [folder]


def test_failed_script_rolls_back_all_versions(tmp_path: Path) -> None:
    path = tmp_path / recovery.DATABASE
    recovery.migrate(path, BASE)
    with pytest.raises(sqlite3.OperationalError, match="no such table"):
        recovery.migrate(path, (*BASE, LATER, "INSERT INTO missing VALUES (1);"))
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("PRAGMA user_version").fetchone() == (1,)
        assert len(db.execute("PRAGMA table_info(library)").fetchall()) == 2
    assert len(list((tmp_path / "recovery").glob("schema-*"))) == 1


@pytest.mark.parametrize("version", [-1, 0, 2])
def test_unknown_versions_preserve_rows(tmp_path: Path, version: int) -> None:
    path = tmp_path / recovery.DATABASE
    with closing(sqlite3.connect(path)) as db:
        db.executescript("CREATE TABLE important(content); INSERT INTO important VALUES ('old');")
        db.execute(f"PRAGMA user_version={version}")
    with pytest.raises(ConflictError):
        recovery.migrate(path, BASE)
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("SELECT * FROM important").fetchall() == [("old",)]
        assert db.execute("PRAGMA user_version").fetchone() == (version,)


@pytest.mark.parametrize("failure", ["space", "interruption", "corruption", "version", "orphan"])
def test_invalid_or_interrupted_snapshot_blocks_upgrade(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, failure: str
) -> None:
    path = tmp_path / recovery.DATABASE
    recovery.migrate(path, BASE)
    if failure == "space":
        usage = shutil.disk_usage(tmp_path)
        monkeypatch.setattr(shutil, "disk_usage", lambda _: usage._replace(free=0))
    elif failure == "interruption":

        def partial(_src: Path, dst: Path) -> None:
            dst.write_bytes(b"incomplete")
            raise OSError("simulated interrupted copy")

        monkeypatch.setattr(shutil, "copyfile", partial)
    elif failure == "corruption":
        monkeypatch.setattr(shutil, "copyfile", lambda _, dst: dst.write_bytes(b"corrupt"))
    elif failure == "version":
        with pytest.raises(ConflictError, match="unexpected schema"):
            recovery.checkpoint(path, 0, 2)
        return
    else:
        with closing(sqlite3.connect(path)) as db:
            db.executescript("CREATE TABLE children(ref REFERENCES library(id)); INSERT INTO children VALUES (42);")
    with pytest.raises((ConflictError, InsufficientStorageError, OSError)):
        recovery.migrate(path, (*BASE, LATER))
    assert not list((tmp_path / "recovery").iterdir())
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("PRAGMA user_version").fetchone() == (1,)


def test_terminated_upgrade_reopens_the_original_and_retries(tmp_path: Path) -> None:
    """Stop a separate interpreter after DDL/version writes, immediately before the migration commit."""
    path = tmp_path / recovery.DATABASE
    recovery.migrate(path, BASE)
    with closing(sqlite3.connect(path)) as db:
        db.execute("INSERT INTO library VALUES(1, 'fixture before termination')")
        db.commit()
    program = """
import os, sys
from pathlib import Path
from ltts import recovery_sqlite as recovery
original = recovery._validate
def terminate_before_commit(conn):
    if conn.execute("PRAGMA user_version").fetchone()[0] == 2:
        os._exit(76)
    original(conn)
recovery._validate = terminate_before_commit
recovery.migrate(Path(sys.argv[1]), ("", "ALTER TABLE library ADD COLUMN revision INTEGER DEFAULT 1;"))
"""
    result = subprocess.run([sys.executable, "-c", program, str(path)], check=False, timeout=30)  # noqa: S603 - fixed test program
    assert result.returncode == 76
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("PRAGMA user_version").fetchone()[0] == 1
        assert db.execute("SELECT * FROM library").fetchall() == [(1, "fixture before termination")]
    [saved] = list((tmp_path / "recovery").glob("schema-*"))
    with closing(sqlite3.connect(saved / recovery.DATABASE)) as restored:
        assert restored.execute("SELECT * FROM library").fetchall() == [(1, "fixture before termination")]
    recovery.migrate(path, (*BASE, LATER))
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("SELECT * FROM library").fetchall() == [(1, "fixture before termination", 1)]
