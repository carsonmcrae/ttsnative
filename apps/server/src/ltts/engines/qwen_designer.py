# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Expose Qwen Voice Designer through the local engine registry.

Scope: Optional pack lifecycle, built-in and saved synthetic voices, and one idle-unloaded GPU
worker that loads either the VoiceDesign or Base checkpoint.
Does NOT belong: Installing dependencies (qwen_designer_install.py), model inference
(qwen_designer_worker.py), or saving user profiles.
"""

from __future__ import annotations

import hashlib
import os
import sys
import threading
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any, override

from ltts.audio import read_audio
from ltts.config import Settings
from ltts.engines.base import (
    AudioClip,
    Engine,
    EngineInfo,
    EnginePerformance,
    EngineStatus,
    InstallOption,
    VoiceInfo,
    VoiceSpec,
)
from ltts.engines.qwen_designer_install import QwenDesignerPack, designer_worker_environment
from ltts.engines.qwen_designer_worker import BASE, DESIGN, SAMPLE_RATE
from ltts.engines.worker_client import WorkerAcceleratorError, WorkerClient, WorkerError
from ltts.engines.worker_launch import prepare_vc_runtime
from ltts.errors import AppError, ConflictError, EngineUnavailableError, SynthesisError
from ltts.jobs import JobContext
from ltts.modelstore.store import ModelStore

NAME = "Qwen Voice Designer"
NARRATOR = "harbor-narrator"
CREDIT = "Synthetic voice · Qwen3-TTS, Apache-2.0"
ATTRIBUTION = (
    "Synthetic speech generated locally from the Qwen3-TTS VoiceDesign and Base models by the Qwen team "
    "(Apache-2.0), using an originally generated reference voice."
)
_ASSETS = Path(__file__).with_name("voice_designer_assets")
_WORKER = Path(__file__).with_name("qwen_designer_worker.py")
_LOAD_TIMEOUT_S = 180.0
_SYNTH_TIMEOUT_S = 180.0
_IDLE_UNLOAD_S = 60.0


def _narrator_files() -> tuple[Path, Path]:
    return _ASSETS / f"{NARRATOR}.wav", _ASSETS / f"{NARRATOR}.txt"


class QwenDesignerEngine(Engine):
    id = "qwen-designer"

    def __init__(self, settings: Settings, _store: ModelStore):
        self._settings = settings
        self._pack = QwenDesignerPack(settings)
        self._lock = threading.RLock()
        self._worker: WorkerClient | None = None
        self._active: tuple[Path, str] | None = None
        self._last_inference_device: str | None = None

    def is_ready(self) -> bool:
        return self._pack.runtime() is not None

    def revision(self) -> str:
        return "qwen3-tts-12hz-1.7b-2026-01/designer-v1"

    def info(self) -> EngineInfo:
        ready, installed_bytes = self.is_ready(), self._pack.installed_bytes()
        update = self._pack.update_available()
        status: EngineStatus = "ready"
        message = "Ready"
        if not ready:
            if update:
                status, message = "needs_repair", "Update the Voice Designer runtime before using it."
            elif self._pack.needs_repair():
                status, message = "needs_repair", "The optional pack needs repair."
            else:
                status, message = "not_installed", "The optional model pack has not been downloaded."
        worker = self._worker
        initialized = "cuda" if worker is not None and worker.running and worker.loaded else None
        return EngineInfo(
            id=self.id,
            name=NAME,
            description="Design a synthetic voice from a written description and use it to read English documents.",
            license="Apache-2.0",
            optional=True,
            status=status,
            status_message=message,
            supports_cloning=False,
            controls=[],
            languages=["English (US)"],
            sample_rate=SAMPLE_RATE,
            device=initialized,
            hardware_note="Requires Windows x64 and a compatible NVIDIA GPU with native bfloat16 support.",
            install_options=[
                InstallOption(
                    id="default",
                    label="Qwen Voice Designer pack",
                    description="Two models for creating a voice and reading with it. Runs locally after download.",
                    download_bytes=self._pack.download_bytes,
                    disk_bytes=self._pack.disk_bytes,
                    recommended=True,
                )
            ],
            installed_bytes=installed_bytes,
            update_available=update,
            blocked_reason=self._pack.blocked_reason() if not ready else None,
            performance=EnginePerformance(
                runtime="PyTorch (CUDA build)" if ready else None,
                initialized_device=initialized,
                last_inference_device=self._last_inference_device,
                recommendation="Uses NVIDIA CUDA for generation and narration.",
            ),
        )

    def voices(self) -> list[VoiceInfo]:
        reference, transcript = _narrator_files()
        if not (reference.is_file() and transcript.is_file()):
            return []
        return [
            VoiceInfo(
                id=f"{self.id}:{NARRATOR}",
                engine_id=self.id,
                name="Harbor Narrator",
                language="English (US)",
                language_code="en-us",
                gender="unspecified",
                category="built-in",
                description="A synthetic voice created with Voice Designer.",
                available=self.is_ready(),
                credit=CREDIT,
                attribution=ATTRIBUTION,
            )
        ]

    def install(self, context: JobContext, option: str | None) -> dict[str, Any]:
        if option not in (None, "default"):
            raise ConflictError("Choose the Qwen Voice Designer pack.", code="invalid_install_option")
        with self._lock:
            self.close()
            return self._pack.install(context)

    def repair(self, context: JobContext) -> dict[str, Any]:
        return self.install(context, None)

    def update(self, context: JobContext) -> dict[str, Any]:
        if not self._pack.update_available():
            raise ConflictError(f"{NAME} is already up to date.", code="no_update")
        return self.install(context, None)

    def uninstall(self) -> None:
        with self._lock:
            self.close()
            self._pack.uninstall()

    def warm_up(self) -> None:
        """Load only on request so the optional models take no VRAM at app startup."""

    def close(self) -> None:
        with self._lock:
            worker, self._worker = self._worker, None
            self._active = None
            self._last_inference_device = None
            if worker is not None:
                worker.close()

    def _client(self, runtime: Path, model: str) -> WorkerClient:
        if self._worker is not None and self._active == (runtime, model):
            return self._worker
        self.close()
        try:
            dlls = prepare_vc_runtime(Path(sys.executable).parent, runtime)
        except EngineUnavailableError as exc:
            raise EngineUnavailableError(
                "The Qwen Voice Designer runtime is damaged. Repair it in Settings → Engines & models.",
                code=exc.code,
            ) from None
        client = WorkerClient(
            [
                str(runtime / "runtime" / "Scripts" / "python.exe"),
                "-I",
                "-X",
                "utf8",
                str(_WORKER),
                str(runtime / "models"),
            ],
            designer_worker_environment(os.environ, dlls, runtime / "hf-cache"),
            runtime,
            min(self._settings.clone_worker_idle_unload_s, _IDLE_UNLOAD_S),
        )
        self._worker, self._active = client, (runtime, model)
        return client

    def _speak(self, model: str, output: Path, **fields: Any) -> None:
        with self._lock:
            runtime = self._pack.runtime()
            if runtime is None:
                self.close()
                raise EngineUnavailableError(
                    "Install Qwen Voice Designer or repair it in Settings → Engines & models.",
                    code="engine_not_installed",
                )
            client = self._client(runtime, model)
            if not client.loaded_for_call():
                try:
                    self._pack.verify(runtime, model)
                    loaded = client.call("load", _LOAD_TIMEOUT_S, model=model)
                    if loaded.get("device") != "cuda":
                        raise WorkerError(
                            "Qwen Voice Designer did not start on the GPU.", code="accelerator_unavailable"
                        )
                    client.loaded = loaded
                except (OSError, AppError):
                    self.close()
                    raise
            try:
                client.call("synthesize", _SYNTH_TIMEOUT_S, output=str(output.resolve()), **fields)
            except WorkerAcceleratorError:
                self.close()
                raise
            self._last_inference_device = "cuda"

    def generate_candidate(self, description: str, text: str, output: Path) -> None:
        with TemporaryDirectory(prefix="voice-design-", dir=output.parent) as staged:
            wave = Path(staged) / "voice.wav"
            self._speak(DESIGN, wave, description=description, text=text)
            wave.replace(output)

    @override
    def synthesize(self, text: str, voice: VoiceSpec, pace: float) -> AudioClip:
        reference, transcript = (voice.reference_path, voice.conditioning_path)
        if voice.key == NARRATOR and reference is None and transcript is None:
            reference, transcript = _narrator_files()
        if reference is None or transcript is None or not reference.is_file() or not transcript.is_file():
            raise SynthesisError(
                "This Qwen voice needs its saved reference and transcript.", code="voice_reference_missing"
            )
        seed = int.from_bytes(hashlib.sha256(f"{voice.take}\0{text}".encode()).digest()[:4], "big")
        with TemporaryDirectory(prefix="qwen-narration-", dir=self._settings.path("tmp")) as staged:
            output = Path(staged) / "voice.wav"
            self._speak(
                BASE,
                output,
                text=text,
                reference=str(reference.resolve()),
                transcript=str(transcript.resolve()),
                seed=seed,
            )
            samples, rate = read_audio(output)
        return AudioClip(samples, rate)
