# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Coordinate optional Kokoro CUDA acceleration.
Scope: Explicit opt-in, installed runtime state, worker selection and CPU fallback.
Does NOT belong: Canonical package pins or model downloads.

Drive the isolated local Kokoro CUDA process and keep CPU fallback available in the server."""

from __future__ import annotations

import logging
import os
import sys
import threading
from pathlib import Path
from typing import Any

import numpy as np

from ltts.common import new_id
from ltts.config import Settings
from ltts.engines.base import AudioClip, DevicePreference, EnginePerformance, VoiceSpec
from ltts.engines.device_preferences import load_device_preference, save_device_preference
from ltts.engines.kokoro_cuda_pack import KokoroCudaPack
from ltts.engines.worker_client import WorkerClient, WorkerError
from ltts.engines.worker_launch import worker_environment
from ltts.errors import EngineUnavailableError
from ltts.jobs import JobContext
from ltts.modelstore.store import ModelStore

log = logging.getLogger("ltts.engines.kokoro.cuda")
CUDA = "CUDAExecutionProvider"
CPU = "CPUExecutionProvider"
_CUDA_REQUIRED = "Install the optional Kokoro NVIDIA CUDA runtime in Engines & models."
_CUDA_FAILED = "Kokoro could not use NVIDIA CUDA. Check the optional runtime and driver, then retry."
_TIMEOUT = 60.0


class KokoroCuda:
    def __init__(self, settings: Settings, store: ModelStore, artifact: str):
        self._settings = settings
        self._store = store
        self._artifact = artifact
        self._path = settings.path() / "kokoro-device"
        self._preference = load_device_preference(self._path)
        self._pack = KokoroCudaPack(settings.resolved_engines_dir / "kokoro-cuda", settings.min_free_disk_mb)
        self._lock = threading.RLock()
        self._failure: str | None = None
        self._worker: WorkerClient | None = None

    def prefers_cuda(self) -> bool:
        return self._preference != "cpu" and self._failure is None and self._pack.runtime() is not None

    def info(self, cpu_initialized: str | None, last_inference: str | None) -> EnginePerformance:
        pack = self._pack.info()
        installed = pack.status == "installed"
        worker = self._worker
        initialized = "cuda" if worker and worker.running and worker.loaded else cpu_initialized
        notice = self._notice(installed)
        return EnginePerformance(
            preference=self._preference if pack.status != "blocked" else None,
            runtime="ONNX Runtime (CPU + optional CUDA)" if installed else "ONNX Runtime (CPU build)",
            initialized_device=initialized,
            last_inference_device=last_inference,
            recommendation=(
                "Automatic uses CUDA for new speech and switches to CPU if CUDA fails."
                if installed
                else "Automatic uses the included CPU runtime. Windows x64 PCs can add NVIDIA CUDA separately."
            ),
            notice=notice,
            diagnostic_code=self._failure,
            accelerator=pack,
        )

    def _notice(self, installed: bool) -> str | None:
        if self._failure is not None:
            if self._preference == "cuda":
                return _CUDA_FAILED
            return "NVIDIA acceleration couldn’t start or stopped working. Kokoro switched to CPU mode."
        return _CUDA_REQUIRED if self._preference in ("gpu", "cuda") and not installed else None

    def select(self, preference: DevicePreference) -> None:
        with self._lock:
            save_device_preference(self._path, preference)
            self._preference, self._failure = preference, None
            self.close()

    def close(self) -> None:
        with self._lock:
            if self._worker is not None:
                self._worker.close()
                self._worker = None

    def _new_worker(self, runtime: Path) -> WorkerClient:
        work_dir = self._settings.path("tmp")
        env = worker_environment(os.environ, Path(sys.executable).parent)
        env.update({"ORT_DISABLE_TELEMETRY": "1", "TMP": str(work_dir), "TEMP": str(work_dir), "TMPDIR": str(work_dir)})
        argv = [sys.executable, "-I", "-B", "-m", "ltts.engines.kokoro_cuda_worker", str(runtime)]
        return WorkerClient(argv, env, work_dir, self._settings.clone_worker_idle_unload_s)

    def _load(self, worker: WorkerClient) -> None:
        if worker.loaded_for_call():
            return
        self._store.require_intact(self._artifact)
        model_path = self._store.file_path(self._artifact, "kokoro-v1.0.onnx")
        voices_path = self._store.file_path(self._artifact, "voices-v1.0.bin")
        loaded = worker.call("load", _TIMEOUT, model=str(model_path), voices=str(voices_path))
        if loaded.get("provider") != CUDA or not loaded.get("cudaKernels"):
            raise WorkerError("CUDA did not run the Kokoro model.", code="accelerator_unavailable")
        worker.loaded = loaded
        log.info("kokoro CUDA ready", extra={"provider": CUDA, "cuda_kernels": loaded["cudaKernels"]})

    def install(self, context: JobContext) -> dict[str, Any]:
        return self._pack.install(context, self._qualify, self._activate)

    def _qualify(self, runtime: Path) -> None:
        worker = self._new_worker(runtime)
        try:
            self._load(worker)
        except (WorkerError, OSError) as exc:
            raise EngineUnavailableError(_CUDA_FAILED, code="accelerator_unavailable") from exc
        finally:
            worker.close()

    def _activate(self, runtime: Path) -> None:
        with self._lock:
            self.close()
            self._pack.publish(runtime)
            self._failure = None

    def uninstall(self) -> None:
        with self._lock:
            if self._preference in ("gpu", "cuda"):
                save_device_preference(self._path, "auto")
                self._preference = "auto"
            self.close()
            self._pack.uninstall()
            self._failure = None

    def synthesize(self, text: str, voice: VoiceSpec, pace: float) -> AudioClip | None:
        with self._lock:
            runtime = self._select_runtime(self._pack.runtime())
            if runtime is None:
                return None
            try:
                if self._worker is None:
                    self._worker = self._new_worker(runtime)
                self._load(self._worker)
                return self._synthesize(self._worker, text, voice, pace)
            except (WorkerError, OSError, ValueError) as exc:
                self._failure = exc.code if isinstance(exc, WorkerError) else type(exc).__name__
                log.warning("kokoro CUDA failed", extra={"failure_code": self._failure})
                self.close()
                self._select_runtime(runtime)  # forced CUDA reports the error
                return None

    def _select_runtime(self, runtime: Path | None) -> Path | None:
        if self._preference == "cuda" and (self._failure is not None or runtime is None):
            raise EngineUnavailableError(
                _CUDA_FAILED if self._failure else _CUDA_REQUIRED, code="accelerator_unavailable"
            )
        return runtime if self._preference != "cpu" and self._failure is None else None

    def _synthesize(self, worker: WorkerClient, text: str, voice: VoiceSpec, pace: float) -> AudioClip:
        output = self._settings.path("tmp") / f"{new_id()}.npy"
        try:
            result = worker.call(
                "synthesize",
                _TIMEOUT,
                text=text,
                key=voice.key,
                language=voice.language_code,
                blend=voice.blend,
                pace=pace,
                output=str(output),
            )
            samples = np.load(output, allow_pickle=False)
            rate = result["sampleRate"]
            if samples.ndim != 1 or not samples.size or not np.isfinite(samples).all() or rate != 24_000:
                raise WorkerError("Kokoro CUDA returned unusable audio.", code="synthesis_invalid_audio")
            times = tuple((int(start), int(end)) for start, end in result["wordTimes"])
            return AudioClip(np.asarray(samples, dtype=np.float32), rate, times)
        finally:
            output.unlink(missing_ok=True)
