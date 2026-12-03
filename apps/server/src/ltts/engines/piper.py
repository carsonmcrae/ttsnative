# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Run optional Piper voice packs through the existing CPU ONNX runtime.

Scope: Pack capabilities, install and repair state, pinned model loading, and phoneme-to-audio inference.
Does NOT belong: The downloader, audio cache, text preparation, or UI.
"""

from __future__ import annotations

import logging
import threading
import unicodedata
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, Literal, override

import numpy as np
from pydantic import BaseModel

from ltts.audio import Float32Array
from ltts.engines.base import (
    SPEAKING_PACE,
    AudioClip,
    Engine,
    EngineInfo,
    EngineStatus,
    InstallOption,
    VoiceInfo,
    VoiceSpec,
)
from ltts.engines.credits import PIPER, PIPER_RUSSIAN, Credit
from ltts.errors import ConflictError, EngineUnavailableError, SynthesisError
from ltts.jobs import JobContext
from ltts.modelstore.store import ModelStore, describe_damage
from ltts.onnx import onnxruntime

if TYPE_CHECKING:
    from kokoro_onnx.tokenizer import Tokenizer
    from onnxruntime import InferenceSession

log = logging.getLogger(__name__)

ARTIFACT = "piper-librivox-en-us"
SAMPLE_RATE = 22_050


@dataclass(frozen=True, slots=True)
class PiperPack:
    engine_id: str
    artifact: str
    name: str
    label: str
    description: str
    language: str
    language_code: str
    filename_locale: str
    phonemizer_locale: str
    voices: tuple[tuple[str, str, Literal["female", "male"]], ...]
    credit: Credit


ENGLISH = PiperPack(
    engine_id="piper",
    artifact=ARTIFACT,
    name="Piper",
    label="LibriVox voice pack",
    description="Kristin and Norman, two US English voices trained on LibriVox audiobooks.",
    language="English (US)",
    language_code="en-us",
    filename_locale="en_US",
    phonemizer_locale="en-us",
    voices=(("kristin", "Kristin", "female"), ("norman", "Norman", "male")),
    credit=PIPER,
)
RUSSIAN = PiperPack(
    engine_id="piper-ru",
    artifact="piper-russian",
    name="Piper Russian",
    label="Russian voice pack",
    description="Denis, a Russian-language voice from Russia.",
    language="Russian (Russia)",
    language_code="ru-ru",
    filename_locale="ru_RU",
    phonemizer_locale="ru",
    voices=(("denis", "Denis", "male"),),
    credit=PIPER_RUSSIAN,
)


def _log_failure(message: str, voice: str, error: Exception) -> None:
    # Native error messages can quote the passage. Keep only the type in shareable logs.
    log.error(message, extra={"voice": voice, "error_type": type(error).__name__})


class NoiseSettings(BaseModel):
    noise_scale: float
    length_scale: float
    noise_w: float


class PiperConfig(BaseModel):
    inference: NoiseSettings
    phoneme_id_map: dict[str, list[int]]


@dataclass(frozen=True, slots=True)
class PiperModel:
    session: InferenceSession
    tokenizer: Tokenizer
    config: PiperConfig
    locale: str

    def speak(self, text: str, pace: float) -> Float32Array:
        phonemes = self.tokenizer.phonemize(" ".join(text.split()), lang=self.locale)
        mapping = self.config.phoneme_id_map
        padding = mapping["_"]
        ids = [*mapping["^"], *padding]
        for phoneme in unicodedata.normalize("NFD", phonemes):
            if symbols := mapping.get(phoneme):
                ids.extend(symbols)
                ids.extend(padding)
        ids.extend(mapping["$"])

        inference = self.config.inference
        speed = min(max(pace, SPEAKING_PACE.minimum), SPEAKING_PACE.maximum)
        output = self.session.run(
            None,
            {
                "input": np.array([ids], dtype=np.int64),
                "input_lengths": np.array([len(ids)], dtype=np.int64),
                "scales": np.array(
                    [inference.noise_scale, inference.length_scale / speed, inference.noise_w], dtype=np.float32
                ),
            },
        )
        return np.asarray(output[0], dtype=np.float32).reshape(-1)


class PiperEngine(Engine):
    def __init__(self, store: ModelStore, pack: PiperPack = ENGLISH):
        self.id = pack.engine_id
        self._pack = pack
        self._store = store
        self._lock = threading.Lock()
        self._models: dict[str, PiperModel] = {}
        self._load_failed = False

    def is_ready(self) -> bool:
        artifact = self._pack.artifact
        return self._store.is_installed(artifact) and not self._store.damage(artifact)

    def revision(self) -> str:
        return f"{self._pack.artifact}/piper-onnx-v1"

    @override
    def info(self) -> EngineInfo:
        pack = self._pack
        art = self._store.artifact(pack.artifact)
        damage = self._store.damage(pack.artifact)
        installed = self._store.is_installed(pack.artifact)
        status: EngineStatus = "ready"
        message = "Ready"
        if damage:
            status, message = "needs_repair", describe_damage(art.label, damage)
        elif not installed:
            status, message = "not_installed", "Voice pack not downloaded"
        elif self._load_failed:
            status, message = "error", "Installed, but a voice could not load"

        return EngineInfo(
            id=self.id,
            name=pack.name,
            description=f"{pack.description} Works offline after download.",
            license=art.license,
            optional=True,
            status=status,
            status_message=message,
            supports_cloning=False,
            controls=[SPEAKING_PACE],
            languages=[pack.language],
            sample_rate=SAMPLE_RATE,
            device="cpu" if installed else None,
            hardware_note="Runs on the CPU. No GPU or separate runtime needed.",
            install_options=[
                InstallOption(
                    id="default",
                    label=pack.label,
                    description=pack.description,
                    download_bytes=art.total_bytes,
                    disk_bytes=art.total_bytes,
                    recommended=True,
                )
            ],
            installed_bytes=self._store.installed_bytes(pack.artifact),
            damaged_files=[item.name for item in damage],
        )

    @override
    def voices(self) -> list[VoiceInfo]:
        pack = self._pack
        ready = self.is_ready()
        return [
            VoiceInfo(
                id=f"{self.id}:{key}",
                engine_id=self.id,
                name=name,
                language=pack.language,
                language_code=pack.language_code,
                gender=gender,
                category="built-in",
                description=pack.label,
                available=ready,
                credit=pack.credit.short,
                attribution=pack.credit.full,
            )
            for key, name, gender in pack.voices
        ]

    def close(self) -> None:
        with self._lock:
            self._models.clear()
            self._load_failed = False

    def warm_up(self) -> None:
        # Optional voices load on first use, so they take no memory when using another engine.
        return

    @override
    def install(self, context: JobContext, option: str | None) -> dict[str, Any]:
        pack = self._pack
        if option not in (None, "default"):
            raise ConflictError(f"Choose the {pack.label} to install {pack.name}.", code="invalid_install_option")

        def progress(received: int, total: int, _name: str) -> None:
            context.update(received / total, f"Downloading the {pack.label}…")

        self._store.install(pack.artifact, progress, lambda: context.canceled)
        self.close()
        return {"artifact": pack.artifact}

    @override
    def repair(self, context: JobContext) -> dict[str, Any]:
        return self.install(context, None)

    @override
    def update(self, context: JobContext) -> dict[str, Any]:
        raise ConflictError(f"{self._pack.name} is already up to date.", code="no_update")

    def uninstall(self) -> None:
        with self._lock:
            self._models.clear()
            self._load_failed = False
            self._store.remove(self._pack.artifact)

    def _model(self, key: str) -> PiperModel:
        pack = self._pack
        with self._lock:
            self._store.require_intact(pack.artifact)
            if not self._store.is_installed(pack.artifact):
                raise EngineUnavailableError(
                    f"Download the {pack.label} in Settings → Engines & models.", code="engine_not_installed"
                )
            if model := self._models.get(key):
                return model

            filename = f"{pack.filename_locale}-{key}-medium.onnx"
            try:
                runtime = onnxruntime()
                from kokoro_onnx.tokenizer import Tokenizer

                config = PiperConfig.model_validate_json(
                    self._store.file_path(pack.artifact, f"{filename}.json").read_bytes()
                )
                # The tokenizer uses the bundled eSpeak and shares its native phonemization lock with Kokoro.
                tokenizer = Tokenizer(vocab=config.phoneme_id_map)
                session = runtime.InferenceSession(
                    str(self._store.file_path(pack.artifact, filename)), providers=["CPUExecutionProvider"]
                )
                model = PiperModel(session, tokenizer, config, pack.phonemizer_locale)
            except Exception as exc:
                self._load_failed = True
                _log_failure("piper model load failed", key, exc)
                raise EngineUnavailableError(
                    "Piper couldn't load this voice. Try reinstalling the voice pack in Settings.",
                    code="engine_load_failed",
                ) from exc
            self._models[key] = model
            self._load_failed = False
            return model

    def synthesize(self, text: str, voice: VoiceSpec, pace: float) -> AudioClip:
        if all(voice.key != key for key, _, _ in self._pack.voices):
            raise SynthesisError("That Piper voice doesn't exist.", code="voice_not_found")
        model = self._model(voice.key)
        try:
            samples = model.speak(text, pace)
        except Exception as exc:
            _log_failure("piper synthesis failed", voice.key, exc)
            raise SynthesisError("Piper couldn't speak this passage.") from exc
        if samples.size == 0 or not np.isfinite(samples).all():
            raise SynthesisError("Piper produced no usable audio for this passage.", code="synthesis_invalid_audio")
        return AudioClip(samples, SAMPLE_RATE)
