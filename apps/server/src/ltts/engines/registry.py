# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Wire engines together and resolve any voice id to an engine plus voice specification.

Scope: Holds the engine instances, maps ``engine:key`` voice ids and the ones attached from outside the
engines (``custom:<profile>``, ``blend:<id>``), merges built-in and custom voices for the library, runs
engine install, update and repair jobs, explains damaged model files when a voice is used, and hands out
the cloning engine for building and fine-tuning studio voices.
Does NOT belong: Engine internals, caching or HTTP.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Iterator
from contextlib import contextmanager, nullcontext
from dataclasses import dataclass
from functools import partial
from threading import Lock

from ltts.engines import install_errors
from ltts.engines.base import (
    DESIGNER_ENGINE,
    AcceleratorConfigurable,
    CandidateDesigner,
    DeviceConfigurable,
    DevicePreference,
    Engine,
    EngineInfo,
    EnginePerformance,
    VoiceBuilder,
    VoiceInfo,
    VoiceSpec,
    VoiceTuner,
)
from ltts.errors import ConflictError, EngineUnavailableError, NotFoundError
from ltts.jobs import VOICE_DESIGN_JOB, JobContext, JobManager, JobOut, JobStatus
from ltts.modelstore.store import ModelDamagedError

CustomVoiceResolver = Callable[[str], tuple[str, VoiceSpec, str]]
CustomVoiceLister = Callable[[], list[VoiceInfo]]
_KOKORO_ACCELERATOR = "kokoro-cuda"
log = logging.getLogger(__name__)

# Only application-defined codes belong in the log. Worker and download details can include
# signed URLs and local paths even when a message is safe to show to the current user.
_ENGINE_JOB_CODES = frozenset({
    "accelerator_out_of_memory", "accelerator_unavailable", "artifact_not_found", "checksum_mismatch",
    "designer_install_failed", "download_failed", "engine_load_failed", "engine_not_installed",
    "engine_runtime_damaged", "engine_timeout", "engine_unavailable", "engine_updating", "engine_worker_failed",
    "insufficient_disk_space", "internal_error", "invalid_install_option", "invalid_option", "model_bundled",
    "model_damaged", "needs_gpu", "no_update", "uv_missing", "uv_not_found",
    install_errors.BLOCKED, install_errors.CERTIFICATE, install_errors.DISK_FULL, install_errors.FAILED,
    install_errors.NETWORK, install_errors.UPDATE_FAILED,
})  # fmt: skip


def _log_engine_job(engine_id: str, operation: str, job_id: str, status: JobStatus, code: str | None) -> None:
    fields = {"engine": engine_id, "operation": operation, "job_id": job_id, "status": status.value}
    if status is JobStatus.FAILED:
        reason = code or ""
        fields["error_code"] = reason if reason in _ENGINE_JOB_CODES else "engine_job_failed"
        log.warning("optional engine job", extra=fields)
    else:
        log.info("optional engine job", extra=fields)


@dataclass(frozen=True, slots=True)
class ResolvedVoice:
    voice_id: str
    engine: Engine
    spec: VoiceSpec
    revision: str


class EngineRegistry:
    def __init__(self, engines: list[Engine], jobs: JobManager):
        self._engines = {engine.id: engine for engine in engines}
        self._jobs = jobs
        self._attached: dict[str, tuple[CustomVoiceResolver, CustomVoiceLister]] = {}
        self._designer_maintenance = Lock()

    def attach_custom_voices(self, resolver: CustomVoiceResolver, lister: CustomVoiceLister) -> None:
        self.attach_voices("custom", resolver, lister)

    def attach_voices(self, prefix: str, resolver: CustomVoiceResolver, lister: CustomVoiceLister) -> None:
        """Voices that live outside the engines, addressed as ``<prefix>:<key>`` (custom voices, blends)."""
        self._attached[prefix] = (resolver, lister)

    def get(self, engine_id: str) -> Engine:
        try:
            return self._engines[engine_id]
        except KeyError as exc:
            raise NotFoundError("Unknown engine.", code="engine_not_found") from exc

    def is_ready(self, engine_id: str) -> bool:
        engine = self._engines.get(engine_id)
        return engine is not None and engine.is_ready()

    def voice_builder(self, engine_id: str) -> VoiceBuilder:
        """The cloning engine, installed and able to build studio voices."""
        engine = self._engines.get(engine_id)
        if engine is None or not engine.is_ready() or not isinstance(engine, VoiceBuilder):
            raise EngineUnavailableError(
                "Install the voice-cloning engine to build a studio voice.", code="engine_not_installed"
            )
        return engine

    def voice_tuner(self, engine_id: str) -> VoiceTuner:
        """The cloning engine, installed and able to fine-tune a studio voice."""
        engine = self._engines.get(engine_id)
        if engine is None or not engine.is_ready() or not isinstance(engine, VoiceTuner):
            raise EngineUnavailableError(
                "Install the voice-cloning engine to fine-tune a studio voice.", code="engine_not_installed"
            )
        return engine

    def all(self) -> list[Engine]:
        return list(self._engines.values())

    def info(self, engine_id: str) -> EngineInfo:
        engine = self.get(engine_id)
        info = engine.info()
        active = self._jobs.find_active("install", engine_id)
        if active is not None:
            info.status = "installing"
            info.install_job_id = active.id
        if info.performance and info.performance.accelerator:
            job = self._jobs.find_active("install", _KOKORO_ACCELERATOR)
            info.performance.accelerator.job_id = job.id if job else None
        return info

    def infos(self) -> list[EngineInfo]:
        return [self.info(engine_id) for engine_id in self._engines]

    def set_preference(self, engine_id: str, preference: DevicePreference) -> EnginePerformance:
        engine = self.get(engine_id)
        if not isinstance(engine, DeviceConfigurable):
            raise ConflictError("This engine has a fixed processing device.", code="device_fixed")
        if self._jobs.find_active("install", engine_id) is not None:
            raise ConflictError("Change the processing device after the installation job finishes.", code="engine_busy")
        return engine.set_preference(preference)

    def install_accelerator(self, confirmed_bytes: int) -> JobOut:
        engine = self._accelerator()
        info = self.info("kokoro")
        pack = info.performance.accelerator if info.performance else None
        if pack is None or pack.download_bytes != confirmed_bytes:
            raise ConflictError("Review the current NVIDIA download size before installing.", code="download_consent")
        if pack.blocked_reason:
            raise EngineUnavailableError(pack.blocked_reason, code="accelerator_unavailable")
        return self._jobs.submit(
            "install",
            {"engineId": "kokoro", "accelerator": "cuda"},
            engine.install_accelerator,
            key=_KOKORO_ACCELERATOR,
            observe=partial(_log_engine_job, _KOKORO_ACCELERATOR, "install"),
        )

    def uninstall_accelerator(self) -> None:
        if self._jobs.find_active("install", _KOKORO_ACCELERATOR) is not None:
            raise ConflictError("Wait for the CUDA installation or cancel it first.", code="install_running")
        self._accelerator().uninstall_accelerator()

    def _accelerator(self) -> AcceleratorConfigurable:
        engine = self.get("kokoro")
        if not isinstance(engine, AcceleratorConfigurable):
            raise ConflictError("Kokoro has no optional runtime in this installation.", code="device_fixed")
        return engine

    def voices(self) -> list[VoiceInfo]:
        voices = [voice for engine in self._engines.values() for voice in engine.voices()]
        for _, lister in self._attached.values():
            voices.extend(lister())
        return voices

    def resolve(self, voice_id: str) -> ResolvedVoice:
        prefix, _, key = voice_id.partition(":")
        if prefix in self._attached:
            engine_id, spec, revision = self._attached[prefix][0](key)
            engine = self.get(engine_id)
        elif prefix in ("custom", "blend"):
            raise NotFoundError("That voice doesn't exist.", code="voice_not_found")
        else:
            engine = self.get(prefix)
            known = {voice.id for voice in engine.voices()}
            if voice_id not in known:
                raise NotFoundError("That voice doesn't exist.", code="voice_not_found")
            language = next((v.language_code for v in engine.voices() if v.id == voice_id), "en-us")
            spec, revision = VoiceSpec(key=key, language_code=language), "builtin"
        if not engine.is_ready():
            info = engine.info()
            if info.status == "needs_repair":
                raise ModelDamagedError(
                    f"{info.status_message} Open Settings → Engines & models to repair it.",
                    details={"engineId": engine.id, "files": info.damaged_files},
                )
            raise EngineUnavailableError(
                f"The {info.name} engine isn't installed. Install it from Settings → Engines & models.",
                code="engine_not_installed",
                details={"engineId": engine.id},
            )
        return ResolvedVoice(voice_id, engine, spec, revision)

    def start_voice_design(self, count: int, work: Callable[[JobContext, CandidateDesigner], dict[str, int]]) -> JobOut:
        with self._designer_maintenance:
            if self._jobs.find_active("install", DESIGNER_ENGINE) is not None:
                raise ConflictError("Wait for the Voice Designer installation to finish.", code="engine_busy")
            engine = self._engines.get(DESIGNER_ENGINE)
            if engine is None or not isinstance(engine, CandidateDesigner) or not engine.is_ready():
                raise EngineUnavailableError(
                    "Install Voice Designer from Settings → Engines & models first.",
                    code="engine_not_installed",
                    details={"engineId": DESIGNER_ENGINE},
                )
            return self._jobs.submit(VOICE_DESIGN_JOB, {"count": count}, lambda context: work(context, engine))

    @contextmanager
    def _engine_change(self, engine_id: str) -> Iterator[None]:
        designer = engine_id == DESIGNER_ENGINE
        with self._designer_maintenance if designer else nullcontext():
            if designer and self._jobs.list_active(VOICE_DESIGN_JOB):
                raise ConflictError("Wait for Voice Designer to finish generating voices.", code="engine_busy")
            yield

    def install(self, engine_id: str, option: str | None) -> JobOut:
        engine = self.get(engine_id)
        with self._engine_change(engine_id):
            return self._jobs.submit(
                "install",
                {"engineId": engine_id, "option": option},
                lambda ctx: engine.install(ctx, option),
                key=engine_id,
                observe=partial(_log_engine_job, engine.id, "install"),
            )

    def update(self, engine_id: str) -> JobOut:
        """Runs as an ``install`` job so status, progress, de-duplication and uninstall guards are shared."""
        engine = self.get(engine_id)
        with self._engine_change(engine_id):
            if (active := self._jobs.find_active("install", engine_id)) is not None:
                return active
            if not (info := engine.info()).update_available:
                raise ConflictError(f"{info.name} is already up to date.", code="no_update")
            return self._jobs.submit(
                "install",
                {"engineId": engine_id, "update": True},
                engine.update,
                key=engine_id,
                observe=partial(_log_engine_job, engine.id, "update"),
            )

    def repair(self, engine_id: str) -> JobOut:
        """Re-download damaged model files as an ``install`` job (shared progress, cancel and guards)."""
        engine = self.get(engine_id)
        with self._engine_change(engine_id):
            if (active := self._jobs.find_active("install", engine_id)) is not None:
                return active
            if (info := engine.info()).status != "needs_repair":
                raise ConflictError(f"{info.name}'s model files are intact.", code="no_repair_needed")
            return self._jobs.submit(
                "install",
                {"engineId": engine_id, "repair": True},
                engine.repair,
                key=engine_id,
                observe=partial(_log_engine_job, engine.id, "repair"),
            )

    def uninstall(self, engine_id: str) -> None:
        with self._engine_change(engine_id):
            active = self._jobs.find_active("install", engine_id)
            if active is not None and active.status in (JobStatus.QUEUED, JobStatus.RUNNING):
                raise EngineUnavailableError(
                    "Wait for the installation to finish or cancel it first.", code="install_running"
                )
            self.get(engine_id).uninstall()
