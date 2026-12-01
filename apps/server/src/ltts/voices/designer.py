# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Keep Voice Designer auditions private until the owner chooses one to keep.

Scope: Bounded audition jobs, temporary WAVs, transcript retention and selection of saved references.
Does NOT belong: HTTP validation, model loading or the persistent profile transaction.
"""

from __future__ import annotations

import shutil
import time
from dataclasses import dataclass
from pathlib import Path
from threading import Lock
from typing import TYPE_CHECKING

import soundfile as sf

from ltts.common import ensure_free_space, new_id
from ltts.errors import NotFoundError, SynthesisError
from ltts.jobs import VOICE_DESIGN_JOB, JobOut, JobStatus

if TYPE_CHECKING:
    from ltts.config import Settings
    from ltts.engines.base import CandidateDesigner
    from ltts.engines.registry import EngineRegistry
    from ltts.jobs import JobContext, JobManager
    from ltts.voices.profiles import VoiceProfileOut, VoiceProfileService

MAX_CANDIDATES = 3
_RATE = 24_000
_MAX_SECONDS = 60
_MAX_BYTES = _RATE * _MAX_SECONDS * 2 + 1_024  # mono PCM-16 plus headers
_KEEP_BATCHES = 2
_RETAIN_S = 2 * 60 * 60


@dataclass(frozen=True, slots=True)
class Auditions:
    ids: tuple[str, ...]
    expires: float
    text: str


def _missing() -> NotFoundError:
    return NotFoundError("That audition is no longer available. Generate a new one.", code="audition_missing")


def _check_wave(path: Path) -> None:
    error = SynthesisError("Voice Designer returned an unusable audition.", code="invalid_audition")
    try:
        if path.stat().st_size > _MAX_BYTES:
            raise error
        info = sf.info(path)
    except (FileNotFoundError, sf.LibsndfileError) as exc:
        raise error from exc
    if (info.format, info.subtype, info.channels, info.samplerate) != ("WAV", "PCM_16", 1, _RATE):
        raise error
    if not 0.15 < info.duration <= _MAX_SECONDS:
        raise error


class VoiceDesigner:
    def __init__(self, settings: Settings, jobs: JobManager, engines: EngineRegistry, profiles: VoiceProfileService):
        self._settings = settings
        self._jobs = jobs
        self._engines = engines
        self._profiles = profiles
        self._lock = Lock()
        # The prompt stays in the job closure. Only the text needed for a reusable voice is held here,
        # until its audition expires or the host app closes. Pending WAVs are under the usual startup temp cleanup.
        self._batches: dict[str, Auditions] = {}

    def _folder(self, job_id: str) -> Path:
        return self._settings.path("tmp", "voice-designer") / job_id

    def start(self, description: str, text: str, count: int) -> JobOut:
        return self._engines.start_voice_design(
            count, lambda context, engine: self._generate(context, engine, description, text, count)
        )

    def _generate(
        self, context: JobContext, engine: CandidateDesigner, description: str, text: str, count: int
    ) -> dict[str, int]:
        folder = self._folder(context.job_id)
        ensure_free_space(folder.parent, count * _MAX_BYTES, self._settings.min_free_disk_mb)
        folder.mkdir()
        ids = tuple(new_id() for _ in range(count))
        try:
            for index, candidate in enumerate(ids):
                context.check()
                context.update(index / count, f"Generating audition {index + 1} of {count}…", force=True)
                path = folder / f"{candidate}.wav"
                engine.generate_candidate(description, text, path)
                _check_wave(path)
            with self._lock:
                context.check()
                self._batches[context.job_id] = Auditions(ids, time.monotonic() + _RETAIN_S, text)
                self._prune()
        except BaseException:
            shutil.rmtree(folder, ignore_errors=True)
            raise
        return {"count": count}

    def _prune(self) -> None:
        now = time.monotonic()
        excess = len(self._batches) - _KEEP_BATCHES
        for index, (job_id, batch) in enumerate(tuple(self._batches.items())):
            if index < excess or batch.expires <= now:
                del self._batches[job_id]
                shutil.rmtree(self._folder(job_id), ignore_errors=True)

    def _job(self, job_id: str) -> JobOut:
        job = self._jobs.get(job_id)
        if job.kind != VOICE_DESIGN_JOB:
            raise NotFoundError("That Voice Designer job does not exist.", code="job_not_found")
        return job

    def details(self, job_id: str) -> tuple[JobOut, tuple[str, ...]]:
        job = self._job(job_id)
        with self._lock:
            self._prune()
            batch = self._batches.get(job_id)
            return job, batch.ids if batch is not None and job.status == JobStatus.SUCCEEDED else ()

    def _audition(self, job_id: str, candidate_id: str) -> tuple[Path, str]:
        """Called while holding the draft lock so a selected audition cannot expire during its use."""
        job = self._job(job_id)
        self._prune()
        batch = self._batches.get(job_id)
        if job.status != JobStatus.SUCCEEDED or batch is None or candidate_id not in batch.ids:
            raise _missing()
        return self._folder(job_id) / f"{candidate_id}.wav", batch.text

    def preview(self, job_id: str, candidate_id: str) -> bytes:
        with self._lock:
            path, _ = self._audition(job_id, candidate_id)
            try:
                with path.open("rb") as wave:
                    return wave.read(_MAX_BYTES)
            except FileNotFoundError as exc:
                raise _missing() from exc

    def save(self, job_id: str, candidate_id: str, name: str) -> VoiceProfileOut:
        with self._lock:
            path, transcript = self._audition(job_id, candidate_id)
            if not path.is_file():
                raise _missing()
            ensure_free_space(path.parent, path.stat().st_size, self._settings.min_free_disk_mb)
            return self._profiles.create_designed(candidate_id, name, path, transcript)
