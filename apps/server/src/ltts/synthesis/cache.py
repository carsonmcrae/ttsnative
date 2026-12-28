# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Content-addressed, size-bounded cache of synthesised segment audio.

Scope: Keys are SHA-256 over everything that affects the sound (engine revision, voice + its
revision, pace, boundary pause, exact spoken text, pipeline version), so changing any of them can
never serve stale audio. Files are written atomically; least-recently-used entries are evicted
past the configured limit; entries can be purged per voice (used when a voice is deleted).
Does NOT belong: Deciding what to synthesise (``service.py``).
"""

from __future__ import annotations

import errno
import hashlib
import json
import os
import sqlite3
import threading
from collections import Counter
from collections.abc import Iterator
from contextlib import ExitStack, contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

import psutil

from ltts.common import ApiModel, new_id
from ltts.db import Database
from ltts.errors import ConflictError, InsufficientStorageError
from ltts.storage_files import linked, regular

PIPELINE_VERSION = 2  # Speech levels changed for preview, playback and resumable export clips.


@dataclass(frozen=True, slots=True)
class CachedAudio:
    key: str
    path: Path
    duration_s: float
    word_timing: str | None = None

    def words_for(self, text: str) -> str | None:
        source, _, intervals = (self.word_timing or "").partition(":")
        return intervals if source == _text_digest(text) else None


def _text_digest(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def encode_word_timing(text: str, times: tuple[tuple[int, int], ...]) -> str | None:
    return f"{_text_digest(text)}:{json.dumps(times, separators=(',', ':'))}" if times else None


def cache_key(**parts: object) -> str:
    payload = json.dumps({**parts, "pipeline": PIPELINE_VERSION}, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


class CleanupResult(ApiModel):
    removed_entries: int = 0
    recovered_bytes: int = 0
    active_entries: int = 0
    failed_entries: int = 0


_BEGIN_IMMEDIATE = "BEGIN IMMEDIATE"
_DELETE_PREFERENCE = "DELETE FROM preferences WHERE key=?"
_LIMIT_KEY = "audio-cache-limit-bytes"
_LEASE = "audio-cache-lease/"
_DROP = "audio-cache-retired/"


def _live_pins(conn: sqlite3.Connection) -> set[str]:
    """A crashed renderer leaves a record, but its process identity cannot keep a clip pinned."""
    pins: set[str] = set()
    owners: dict[str, bool] = {}
    for (record,) in conn.execute("SELECT key FROM preferences WHERE key GLOB 'audio-cache-lease/*'").fetchall():
        owner, _, key = record.removeprefix(_LEASE).partition("/")
        if owner not in owners:
            try:
                pid, created, _ = owner.split(":")
                owners[owner] = int(psutil.Process(int(pid)).create_time() * 1000) == int(created)
            except (ValueError, psutil.NoSuchProcess):
                owners[owner] = False
            except psutil.AccessDenied:
                owners[owner] = True
        if owners[owner]:
            pins.add(key)
        else:
            conn.execute(_DELETE_PREFERENCE, (record,))
    return pins


_leases: ContextVar[ExitStack | None] = ContextVar("audio_consumer", default=None)


@contextmanager
def consuming_audio() -> Iterator[ExitStack]:
    """Own render reservations until a consumer has read the bytes, including on cancellation."""
    with ExitStack() as stack:
        token = _leases.set(stack)
        try:
            yield stack
        finally:
            _leases.reset(token)


class AudioCache:
    def __init__(self, root: Path, db: Database, max_bytes: int):
        self.root = root
        self._db = db
        self.recommended_bytes = max_bytes
        self._owner = f"{os.getpid()}:{int(psutil.Process().create_time() * 1000)}:{new_id()}"
        self._lock = threading.RLock()
        self._pins: Counter[str] = Counter()
        with db.connect() as conn:
            setting = conn.execute("SELECT value_json FROM preferences WHERE key=?", (_LIMIT_KEY,)).fetchone()
        self._max_bytes = int(setting[0]) if setting else max_bytes
        self._reconcile()
        self.evict()

    def _path(self, key: str) -> Path:
        if not key.isascii() or not key.isalnum():
            raise ValueError("Invalid audio cache key")
        return self.root / key[:2] / f"{key}.wav"

    def reserve_for_consumer(self, key: str) -> None:
        stack = _leases.get()
        if stack is not None:
            stack.enter_context(self.reserve(key))

    @contextmanager
    def reserve(self, key: str) -> Iterator[None]:
        """Protect a clip from queue submission through its final read or HTTP response."""
        record = f"{_LEASE}{self._owner}/{key}"
        with self._lock:
            if not self._pins[key]:
                with self._db.connect() as conn:
                    conn.execute("INSERT INTO preferences VALUES (?, 'true')", (record,))
            self._pins[key] += 1
        try:
            yield
        finally:
            with self._lock:
                self._pins[key] -= 1
                if not self._pins[key]:
                    del self._pins[key]
                    with self._db.connect() as conn:
                        conn.execute(_DELETE_PREFERENCE, (record,))
                        retired = conn.execute("SELECT 1 FROM preferences WHERE key=?", (_DROP + key,)).fetchone()
                    if retired:
                        self._remove(only=key)
                    self.evict()

    def get(self, key: str) -> CachedAudio | None:
        with self._lock, self._db.connect() as conn:
            row = conn.execute("SELECT duration_s, word_timing FROM audio_cache WHERE key = ?", (key,)).fetchone()
            if row is None:
                return None
            path = self._path(key)
            if not regular(path, self.root.parent):
                conn.execute("DELETE FROM audio_cache WHERE key = ?", (key,))
                return None
            conn.execute("UPDATE audio_cache SET last_used_at = ? WHERE key = ?", (datetime.now(UTC).isoformat(), key))
        return CachedAudio(key, path, row["duration_s"], row["word_timing"])

    def put(
        self, key: str, wav: bytes, duration_s: float, engine_id: str, voice_id: str, word_timing: str | None = None
    ) -> CachedAudio:
        path = self._path(key)
        tmp = path.with_name(f"{path.name}.{new_id()}.tmp")
        with self._lock:
            for folder in (self.root.parent, self.root, path.parent):
                folder.mkdir(parents=True, exist_ok=True)
                if linked(folder.lstat()):
                    raise ConflictError("The audio cache location is unavailable.", code="cache_location")
            try:
                with tmp.open("xb") as stream:
                    stream.write(wav)
                now = datetime.now(UTC).isoformat()
                with self._db.connect() as conn:
                    conn.execute(_BEGIN_IMMEDIATE)
                    existing = conn.execute(
                        "SELECT duration_s, word_timing FROM audio_cache WHERE key=?", (key,)
                    ).fetchone()
                    if existing and key in _live_pins(conn) and regular(path, self.root.parent):
                        return CachedAudio(key, path, existing[0], existing[1])
                    conn.execute(
                        "INSERT OR REPLACE INTO audio_cache VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                        (key, path.name, len(wav), duration_s, engine_id, voice_id, now, now, word_timing),
                    )
                    tmp.replace(path)
            except OSError as exc:
                if exc.errno == errno.ENOSPC:
                    raise InsufficientStorageError(
                        "The disk is full. Free space and try again.", code="disk_full"
                    ) from exc
                raise
            finally:
                tmp.unlink(missing_ok=True)
            self.evict()
        return CachedAudio(key, path, duration_s, word_timing)

    def total_bytes(self) -> int:
        return self.stats()["bytes"]

    def stats(self) -> dict[str, int]:
        with self._lock, self._db.connect() as conn:
            row = conn.execute("SELECT COUNT(*), COALESCE(SUM(size_bytes), 0) FROM audio_cache").fetchone()
            limit = conn.execute("SELECT value_json FROM preferences WHERE key=?", (_LIMIT_KEY,)).fetchone()
            self._max_bytes = int(limit[0]) if limit else self.recommended_bytes
            return {"entries": int(row[0]), "bytes": int(row[1]), "limitBytes": self._max_bytes}

    def _reconcile(self) -> None:
        """Recheck actual file sizes after a restart or before the owner changes the budget."""
        with self._db.connect() as conn:
            conn.execute(_BEGIN_IMMEDIATE)
            _live_pins(conn)
            for key, size in conn.execute("SELECT key, size_bytes FROM audio_cache").fetchall():
                try:
                    info = regular(self._path(key), self.root.parent)
                except (OSError, ValueError):
                    continue
                if info is None:
                    conn.execute("DELETE FROM audio_cache WHERE key=?", (key,))
                elif size != info.st_size:
                    conn.execute("UPDATE audio_cache SET size_bytes=? WHERE key=?", (info.st_size, key))

    def configure(self, limit: int | None) -> CleanupResult:
        with self._lock:
            self._reconcile()
            with self._db.connect() as conn:
                if limit is None:
                    conn.execute(_DELETE_PREFERENCE, (_LIMIT_KEY,))
                else:
                    conn.execute("INSERT OR REPLACE INTO preferences VALUES (?, ?)", (_LIMIT_KEY, str(limit)))
            self._max_bytes = self.recommended_bytes if limit is None else limit
            return self._remove(excess=self.total_bytes() - self._max_bytes)

    def _remove_file(self, key: str, result: CleanupResult) -> bool:
        try:
            path = self._path(key)
            info = regular(path, self.root.parent)
            if info is not None:
                path.unlink()
                result.removed_entries += 1
                result.recovered_bytes += info.st_size if info.st_nlink == 1 else 0
        except (OSError, ValueError):
            result.failed_entries += 1
            return False
        return True

    def _remove(self, *, excess: int | None = None, voice: str | None = None, only: str | None = None) -> CleanupResult:
        result = CleanupResult()
        if excess is not None and excess <= 0:
            return result
        with self._db.connect() as conn:
            conn.execute(_BEGIN_IMMEDIATE)
            pins = _live_pins(conn)
            rows = conn.execute(
                "SELECT key, size_bytes FROM audio_cache WHERE (? IS NULL OR voice_id=?) AND (? IS NULL OR key=?) "
                "ORDER BY last_used_at, rowid",
                (voice, voice, only, only),
            ).fetchall()
            for key, size in rows:
                if key in pins:
                    if voice is not None:
                        conn.execute("INSERT OR REPLACE INTO preferences VALUES (?, 'true')", (_DROP + key,))
                    result.active_entries += 1
                    continue
                if not self._remove_file(key, result):
                    continue
                conn.execute("DELETE FROM audio_cache WHERE key=?", (key,))
                conn.execute(_DELETE_PREFERENCE, (_DROP + key,))
                if excess is not None:
                    excess -= size
                    if excess <= 0:
                        break
        return result

    def evict(self) -> int:
        with self._lock:
            return self._remove(excess=self.total_bytes() - self._max_bytes).removed_entries

    def purge_voice(self, voice_id: str) -> int:
        with self._lock:
            return self._remove(voice=voice_id).removed_entries

    def cleanup(self) -> CleanupResult:
        with self._lock:
            return self._remove()

    def clear(self) -> int:
        return self.cleanup().removed_entries
