# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Measure export time and estimate the work left in a chapter and the export queue.

Scope: A monotonic clock per run and a generation rate weighted by text length and speaking pace.
Does NOT belong: Persistent job history, progress writes or predicting final encoding time.
"""

from __future__ import annotations

from collections import defaultdict
from math import ceil
from threading import Lock
from time import monotonic

from ltts.exports import capacity
from ltts.exports.assemble import Row
from ltts.exports.models import ExportRequest, ExportTimingOut
from ltts.jobs import JobOut, JobStatus

SYNTHESIS_SHARE = 0.96


def _waiting_audio(active: list[JobOut]) -> float | None:
    # Reuse the admission estimate without rereading each queued book on every poll.
    waiting = 0.0
    for job in active:
        if job.status == JobStatus.QUEUED:
            if "estimatedBytes" not in job.payload:  # resumed from an older library
                return None
            request = ExportRequest.model_validate(job.payload)
            seconds = job.payload["estimatedBytes"] / capacity.bytes_per_second(request)
            waiting += seconds * max(0, 1 - job.progress / SYNTHESIS_SHARE)
    return waiting


class ExportTimer:
    """One worker advances the clock. Any number of clients can read the same snapshot."""

    def __init__(self, job_id: str, rows: list[Row], pace: float) -> None:
        self._lock = Lock()
        self._job_id = job_id
        self._pace = pace
        self._chapter: int | None = rows[0].section
        self._chapters: defaultdict[int, float] = defaultdict(float)
        for row in rows:
            self._chapters[row.section] += self._weight(row)
        self._remaining = sum(self._chapters.values())
        self._generated = self._spent = 0.0
        self._start = self._last = monotonic()

    def _weight(self, row: Row) -> float:
        return capacity.audio_seconds(len(row.text), 1, self._pace)

    def advance(self, row: Row, next_chapter: int | None, *, reused: bool) -> None:
        with self._lock:
            now = monotonic()
            work = self._weight(row)
            self._chapters[row.section] -= work
            self._remaining -= work
            self._chapter = next_chapter
            if not reused:
                self._spent += now - self._last
                self._generated += work
            self._last = now

    def snapshot(self, active: list[JobOut]) -> ExportTimingOut:
        waiting = _waiting_audio(active)
        with self._lock:
            now = monotonic()
            chapter = self._chapter
            chapter_left = queue_left = None
            if self._generated and chapter is not None:
                rate = self._spent / self._generated
                current = now - self._last
                chapter_left = max(1, ceil(rate * self._chapters[chapter] - current))
                if waiting is not None:
                    later = max(0.0, self._remaining - self._chapters[chapter])
                    queue_left = chapter_left + round(rate * (later + waiting))
            return ExportTimingOut(
                job_id=self._job_id,
                elapsed_s=int(now - self._start),
                chapter=None if chapter is None else chapter + 1,
                chapter_remaining_s=chapter_left,
                queue_remaining_s=queue_left,
            )
