# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Kokoro-82M via kokoro-onnx — the lightweight, CPU-friendly default engine.

Scope: Reports install state of the checksum-pinned model artifact (including damaged files), installs,
repairs and removes it through the model store, verifies every file before lazily loading one ONNX
session (thread-safe double-checked), lists the 54 built-in voices with metadata, and synthesises
24 kHz mono audio with a native pace control, rejecting empty or non-finite output. A blended voice
is the weighted mix of its built-in voices' style vectors (kokoro-onnx takes a style array directly).
Does NOT belong: Text segmentation, pauses between segments or caching (``synthesis``).
"""

from __future__ import annotations

import logging
import threading
from typing import Any, override

import numpy as np

from ltts.config import Settings
from ltts.engines.base import (
    SPEAKING_PACE,
    AudioClip,
    DevicePreference,
    Engine,
    EngineInfo,
    EnginePerformance,
    EngineStatus,
    InstallOption,
    VoiceInfo,
    VoiceSpec,
)
from ltts.engines.credits import KOKORO
from ltts.engines.kokoro_cuda import KokoroCuda
from ltts.engines.kokoro_voices import GRADES, describe
from ltts.engines.word_timing import word_times
from ltts.errors import ConflictError, EngineUnavailableError, SynthesisError
from ltts.jobs import JobContext
from ltts.modelstore.store import Damage, ModelStore, describe_damage
from ltts.onnx import onnxruntime

log = logging.getLogger("ltts.engines.kokoro")
ARTIFACT = "kokoro-v1.0"
ENGINE_CODE_VERSION = "kokoro-onnx-0.6-timed"
SAMPLE_RATE = 24_000


class KokoroEngine(Engine):
    id = "kokoro"

    def __init__(self, store: ModelStore, settings: Settings | None = None):
        self._store = store
        self._lock = threading.Lock()
        self._model: Any = None
        self._load_error: str | None = None
        self._voice_ids: list[str] = []
        self._inference_device: str | None = None
        self._cuda = KokoroCuda(settings, store, ARTIFACT) if settings else None

    # -- lifecycle -------------------------------------------------------
    def is_ready(self) -> bool:
        return self._store.is_installed(ARTIFACT) and not self._store.damage(ARTIFACT)

    def _ensure_loaded(self) -> Any:
        if self._model is not None:
            return self._model
        if not self._store.is_installed(ARTIFACT) and not self._store.damage(ARTIFACT):
            raise EngineUnavailableError(
                "The Kokoro voice model isn't installed yet. Install it from Settings → Engines & models.",
                code="engine_not_installed",
            )
        with self._lock:
            if self._model is None:
                self._store.require_intact(ARTIFACT)  # every file is hashed before the first load
                try:
                    rt = onnxruntime()  # before kokoro_onnx, which imports onnxruntime itself
                    from kokoro_onnx import Kokoro

                    # Idle inference threads can crowd out active work when few CPU cores are available.
                    options = rt.SessionOptions()
                    options.add_session_config_entry("session.intra_op.allow_spinning", "0")
                    # Pin the CPU provider explicitly: kokoro-onnx otherwise enables every provider the
                    # installed onnxruntime exposes, which on some builds includes a remote (Azure) one.
                    session = rt.InferenceSession(
                        str(self._store.file_path(ARTIFACT, "kokoro-v1.0.onnx")),
                        sess_options=options,
                        providers=["CPUExecutionProvider"],
                    )
                    model = Kokoro.from_session(session, str(self._store.file_path(ARTIFACT, "voices-v1.0.bin")))
                    self._voice_ids = sorted(model.get_voices())
                    self._model = model
                    self._load_error = None
                    log.info("kokoro model loaded", extra={"provider": "CPUExecutionProvider", "device": "cpu"})
                except Exception as exc:
                    self._load_error = type(exc).__name__
                    log.exception("kokoro failed to load")
                    raise EngineUnavailableError(
                        "Kokoro could not start. Try reinstalling the model from Settings.",
                        code="engine_load_failed",
                    ) from exc
        return self._model

    def warm_up(self) -> None:
        if self.is_ready() and not (self._cuda and self._cuda.prefers_cuda()):
            self._ensure_loaded()

    def close(self) -> None:
        if self._cuda:
            self._cuda.close()
        with self._lock:
            self._model = None

    def _performance(self, ready: bool) -> EnginePerformance:
        initialized = "cpu" if ready and self._model is not None else None
        if self._cuda:
            return self._cuda.info(initialized, self._inference_device)
        return EnginePerformance(
            runtime="ONNX Runtime (CPU build)",
            initialized_device=initialized,
            last_inference_device=self._inference_device,
            recommendation="Use the CPU. This build of Kokoro supports CPU inference.",
        )

    # -- description -----------------------------------------------------
    def revision(self) -> str:
        return f"{ARTIFACT}/{ENGINE_CODE_VERSION}"

    def _status(self, ready: bool, damage: list[Damage]) -> tuple[EngineStatus, str]:
        if damage:
            return "needs_repair", describe_damage("The Kokoro model", damage)
        if not ready:
            return "not_installed", "Model not installed"
        if self._load_error:
            return "error", f"Installed, but failed to load ({self._load_error})"
        return "ready", "Ready"

    def info(self) -> EngineInfo:
        art = self._store.artifact(ARTIFACT)
        ready = self.is_ready()
        damage = self._store.damage(ARTIFACT)
        status, message = self._status(ready, damage)
        performance = self._performance(ready)
        return EngineInfo(
            id=self.id,
            name="Kokoro",
            description="Fast, natural-sounding built-in voices. Runs comfortably on any modern CPU.",
            license=art.license,
            optional=False,
            status=status,
            status_message=message,
            supports_cloning=False,
            controls=[SPEAKING_PACE],
            languages=[
                "English (US)",
                "English (UK)",
                "Spanish",
                "French",
                "Hindi",
                "Italian",
                "Portuguese (BR)",
                "Japanese",
                "Mandarin Chinese",
            ],
            sample_rate=SAMPLE_RATE,
            device=(performance.initialized_device or "cpu") if ready else None,
            hardware_note="Uses the CPU by default. Compatible Windows PCs can add optional NVIDIA CUDA acceleration.",
            install_options=[
                InstallOption(
                    id="default",
                    label="Kokoro v1.0",
                    description="ONNX model plus 54 voices.",
                    download_bytes=art.total_bytes,
                    disk_bytes=art.total_bytes,
                    recommended=True,
                )
            ],
            installed_bytes=self._store.installed_bytes(ARTIFACT),
            damaged_files=[item.name for item in damage],
            performance=performance,
        )

    def voices(self) -> list[VoiceInfo]:
        voice_ids = self._voice_ids or list(GRADES)
        result = []
        available = self.is_ready()
        for voice_id in voice_ids:
            name, language, gender, note = describe(voice_id)
            result.append(
                VoiceInfo(
                    id=f"{self.id}:{voice_id}",
                    engine_id=self.id,
                    name=name,
                    language=language.name,
                    language_code=language.espeak,
                    gender=gender,  # type: ignore[arg-type]
                    category="built-in",
                    quality_grade=GRADES.get(voice_id),
                    description=note,
                    available=available,
                    credit=KOKORO.short,
                    attribution=KOKORO.full,
                )
            )
        return result

    # -- install ---------------------------------------------------------
    # Kokoro has a single install option, so ``option`` is not consulted.
    @override
    def install(self, context: JobContext, option: str | None) -> dict[str, Any]:
        def progress(done: int, total: int, name: str) -> None:
            context.update(done / total, f"Downloading {name} ({done // 1_048_576} / {total // 1_048_576} MB)")

        self._store.install(ARTIFACT, progress, lambda: context.canceled)
        context.update(1.0, "Loading model…", force=True)
        self.close()
        self._ensure_loaded()
        return {"artifact": ARTIFACT}

    @override
    def repair(self, context: JobContext) -> dict[str, Any]:
        """Installing re-checks every file and downloads only those that fail, so a repair is an install."""
        return self.install(context, None)

    # Nothing runs, so the job context is not used.
    @override
    def update(self, context: JobContext) -> dict[str, Any]:
        """The packaged CPU engine and model update with the app."""
        raise ConflictError("Kokoro is already up to date.", code="no_update")

    def uninstall(self) -> None:
        self.close()
        self._store.remove(ARTIFACT)

    def _accelerator(self) -> KokoroCuda:
        if self._cuda is None:
            raise ConflictError("This engine has a fixed processing device.", code="device_fixed")
        return self._cuda

    def set_preference(self, preference: DevicePreference) -> EnginePerformance:
        self._accelerator().select(preference)
        self._inference_device = None
        return self._performance(self.is_ready())

    def install_accelerator(self, context: JobContext) -> dict[str, Any]:
        if not self.is_ready():
            raise EngineUnavailableError("Install the Kokoro model before adding CUDA.", code="engine_not_installed")
        return self._accelerator().install(context)

    def uninstall_accelerator(self) -> None:
        self._accelerator().uninstall()
        if self._inference_device == "cuda":
            self._inference_device = None

    # -- synthesis -------------------------------------------------------
    def synthesize(self, text: str, voice: VoiceSpec, pace: float) -> AudioClip:
        if self._cuda and self.is_ready() and (clip := self._cuda.synthesize(text, voice, pace)) is not None:
            self._inference_device = "cuda"
            return clip
        model = self._ensure_loaded()
        clip = render_kokoro(model, self._voice_ids, text, voice, pace)
        self._inference_device = "cpu"
        return clip


def render_kokoro(model: Any, voices: list[str], text: str, voice: VoiceSpec, pace: float) -> AudioClip:
    """Use the same voice lookup, pace, audio validation and word timing on both devices."""
    if voice.key not in voices or any(key not in voices for key, _ in voice.blend):
        raise SynthesisError("That Kokoro voice doesn't exist.", code="voice_not_found")
    pace = min(max(pace, SPEAKING_PACE.minimum), SPEAKING_PACE.maximum)
    style: Any = voice.key
    if voice.blend:
        style = sum(np.asarray(model.get_voice_style(key), dtype=np.float32) * weight for key, weight in voice.blend)
    try:
        samples, sample_rate, timings = model.create_timed(text, voice=style, speed=pace, lang=voice.language_code)
    except Exception as exc:
        # Kokoro-onnx error messages may quote the text or phonemes. Log the type only.
        extra = {"voice": voice.key, "chars": len(text), "error_type": type(exc).__name__}
        log.error("kokoro synthesis failed", extra=extra)
        raise SynthesisError("Kokoro couldn't speak this passage.") from exc
    audio = np.asarray(samples, dtype=np.float32)
    if audio.size == 0 or not np.isfinite(audio).all():
        log.error("kokoro produced unusable audio", extra={"voice": voice.key, "samples": int(audio.size)})
        raise SynthesisError(
            "Kokoro produced no usable audio for this passage. If it keeps happening, check the model in "
            "Settings → Engines & models.",
            code="synthesis_invalid_audio",
        )
    words = word_times(text, timings, len(audio) / sample_rate) if voice.language_code.startswith("en") else ()
    return AudioClip(audio, int(sample_rate), words)
