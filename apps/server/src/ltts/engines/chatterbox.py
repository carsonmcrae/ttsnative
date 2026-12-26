# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Optional Chatterbox Turbo engine (MIT) for zero-shot voice cloning, run out-of-process.

Scope: Installs, verifies and updates a locked CPU or CUDA runtime with checksum-pinned weights.
Synthesizes custom or built-in voices with seeded retries and delivery presets, builds studio voices,
and fine-tunes on NVIDIA GPUs. Output is 24 kHz with Resemble's Perth watermark.
Does NOT belong: Profiles (``voices``), uv and install markers (``chatterbox_env.py``), worker launch
(``worker_launch.py``), install prerequisites (``device_policy.py``), or the worker implementation.
"""

from __future__ import annotations

import hashlib
import logging
import math
import os
import shutil
import sys
import threading
from collections.abc import Sequence
from pathlib import Path
from typing import Any, Literal, cast, override

from ltts.audio import read_audio
from ltts.common import MB, ensure_free_space, new_id
from ltts.config import Settings
from ltts.engines.base import (
    AudioClip,
    DevicePreference,
    Engine,
    EngineInfo,
    EnginePerformance,
    EngineStatus,
    InstallOption,
    TuningProgress,
    TuningTake,
    VoiceInfo,
    VoiceSpec,
    VoiceTuner,
)
from ltts.engines.chatterbox_device import ChatterboxDevice
from ltts.engines.chatterbox_env import (
    PROJECT_DIR,
    find_uv,
    lock_digest,
    read_marker,
    sync_environment,
    write_marker,
)
from ltts.engines.chatterbox_studio import DELIVERY, STUDIO_TIMEOUT_S, SYNTH_TIMEOUT_S, ChatterboxStudio
from ltts.engines.cloned_speech import acceptable, plausibility, polish, sentence_style
from ltts.engines.credits import CHATTERBOX
from ltts.engines.device_policy import install_blocker
from ltts.engines.device_preferences import read_preference, save_device_preference
from ltts.engines.worker_client import WorkerAcceleratorError, WorkerClient, WorkerError, WorkerProcessError
from ltts.engines.worker_launch import prepare_vc_runtime, worker_argv, worker_environment
from ltts.errors import ConflictError, EngineUnavailableError
from ltts.hardware import detect_gpus
from ltts.jobs import JobContext
from ltts.modelstore.store import ModelStore, describe_damage

log = logging.getLogger("ltts.engines.chatterbox")
ARTIFACT = "chatterbox-turbo"
ENV_BYTES = {"cuda": 5_400 * MB, "cpu": 1_500 * MB}
UPDATE_FREE_BYTES = 1_000 * MB  # an update only replaces the packages whose locked versions changed
LOAD_TIMEOUT_S = 600.0
ATTEMPTS = 3  # a clip that is implausibly short or long for its text is generated again, with another seed
TAKE_STEP = 7_919  # seeds of successive takes are far apart, so retries of one take never repeat another
NOT_INSTALLED = "Chatterbox isn't installed. Install it from Settings → Engines & models."
UPDATE_REQUIRED = "Update the Chatterbox runtime in Settings → Engines & models before using it."
LOCK_MISSING = "The Chatterbox dependency lock is unavailable. Repair or reinstall TTSNative."


IdleChoice = Literal["default", "30", "60"]
LoadPhase = Literal["idle", "verifying", "loading", "ready"]


class ChatterboxEngine(Engine, ChatterboxStudio, VoiceTuner):
    id = "chatterbox"

    def __init__(self, settings: Settings, store: ModelStore, project_dir: Path = PROJECT_DIR):
        self._settings = settings
        self._store = store
        self._project = project_dir
        self._root = settings.resolved_engines_dir / "chatterbox"
        self._worker: WorkerClient | None = None
        self._lock = threading.RLock()
        self._updating = False
        self._training = False
        self._device = ChatterboxDevice(settings.path() / "chatterbox-device")

        self._phase: LoadPhase = "idle"
        self._idle_path = settings.path() / "chatterbox-idle"
        saved = read_preference(self._idle_path)
        self.idle_choice: IdleChoice = cast(IdleChoice, saved) if saved in ("30", "60") else "default"

    @property
    def startup_phase(self) -> LoadPhase:
        # The synthesis lock can be held for minutes. Status must never wait for it.
        if self._phase != "idle":
            return self._phase
        return "ready" if self._initialized_device() else "idle"

    def _idle_seconds(self) -> float:
        if self.idle_choice == "default":
            return self._settings.clone_worker_idle_unload_s
        return int(self.idle_choice) * 60

    def set_idle(self, choice: IdleChoice) -> None:
        if not self._lock.acquire(blocking=False):
            raise ConflictError("Try again when Chatterbox finishes working.", code="engine_busy")
        try:
            save_device_preference(self._idle_path, choice)
            self.idle_choice = choice
            if self._worker is not None:
                self._worker.idle_unload_s = self._idle_seconds()
        finally:
            self._lock.release()

    @property
    def _venv(self) -> Path:
        return self._root / "venv"

    @property
    def _python(self) -> Path:
        return self._venv / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")

    @property
    def _marker(self) -> Path:
        return self._root / "installed.json"

    def _marker_data(self) -> dict[str, Any]:
        return read_marker(self._marker)

    def _installed_option(self) -> str | None:
        data = self._marker_data()
        option = data.get("extra") or data.get("option")
        return str(option) if option in ("cpu", "cuda") else None

    def _runtime_present(self) -> bool:
        return self._installed_option() is not None and self._python.is_file()

    def _require_lock(self) -> str:
        digest = lock_digest(self._project)
        if digest is None:
            raise EngineUnavailableError(LOCK_MISSING, code="engine_runtime_damaged")
        return digest

    def is_ready(self) -> bool:
        current = lock_digest(self._project)
        return (
            not self._updating
            and self._runtime_present()
            and current is not None
            and self._marker_data().get("lockSha256") == current
            and self._store.is_installed(ARTIFACT)
            and not self._store.damage(ARTIFACT)
        )

    def update_available(self) -> bool:
        """The environment was built from another worker lock, or before locks were recorded (legacy marker)."""
        current = lock_digest(self._project)
        return current is not None and self._runtime_present() and self._marker_data().get("lockSha256") != current

    def revision(self) -> str:
        return f"{ARTIFACT}/worker-5"  # 2: seeds, retries, polish, styles; 3-5: room tone (steady, capped)

    def _options(self) -> list[InstallOption]:
        weights = self._store.artifact(ARTIFACT).total_bytes
        has_nvidia = any(gpu.vendor == "NVIDIA" for gpu in detect_gpus()) and sys.platform != "darwin"
        options = []
        if has_nvidia:
            options.append(InstallOption(
                id="cuda", label="NVIDIA GPU (CUDA)", recommended=False,
                description="Optional runtime for compatible NVIDIA GPUs. Needs about 4 GB of free VRAM.",
                download_bytes=weights + 2_800 * MB, disk_bytes=weights + ENV_BYTES["cuda"]))  # fmt: skip
        options.append(InstallOption(
            id="cpu", label="CPU only",
            recommended=True,
            description="Works everywhere but is much slower than real time on most CPUs.",
            download_bytes=weights + 600 * MB, disk_bytes=weights + ENV_BYTES["cpu"]))  # fmt: skip
        return options

    def info(self) -> EngineInfo:
        ready = self.is_ready()
        update = self.update_available()
        option = self._installed_option()
        device = self._initialized_device()
        damage = self._store.damage(ARTIFACT)
        status: EngineStatus = "needs_repair"
        if damage:
            message = describe_damage("The Chatterbox model", damage)
        elif update:
            message = UPDATE_REQUIRED
        elif ready:
            status, message = "ready", "Ready"
        elif self._runtime_present():
            message = LOCK_MISSING if lock_digest(self._project) is None else "The Chatterbox model needs repair."
        else:
            status, message = "not_installed", "Not installed"
        return EngineInfo(
            id=self.id,
            name="Chatterbox Turbo",
            description=(
                "Creates a voice from a 10–20 second recording of a consenting speaker. Optional; large download."
            ),
            license=self._store.artifact(ARTIFACT).license,
            optional=True,
            status=status,
            status_message=message,
            supports_cloning=True,
            controls=[],
            languages=["English"],
            sample_rate=24_000,
            device=device if ready else None,
            hardware_note=(
                "CPU works everywhere. NVIDIA CUDA needs a compatible runtime and approximately 4 GB of free VRAM."
            ),
            install_options=self._options(),
            blocked_reason=None if ready else install_blocker(),
            installed_bytes=self._store.installed_bytes(ARTIFACT) + int(self._marker_data().get("envBytes", 0)),
            update_available=update,
            damaged_files=[item.name for item in damage],
            performance=self._device.info(option if ready else None, device if ready else None),
        )

    def set_preference(self, preference: DevicePreference) -> EnginePerformance:
        with self._lock:
            if self._training or self._updating:
                raise ConflictError("Change the processing device after the current job finishes.", code="engine_busy")
            self._device.select(preference)
            self.close()
            return self._device.info(self._installed_option(), None)

    def voices(self) -> list[VoiceInfo]:
        return [
            VoiceInfo(
                id=f"{self.id}:default",
                engine_id=self.id,
                name="Chatterbox default",
                language="English",
                language_code="en",
                gender="female",
                category="built-in",
                description="The model's built-in reference voice.",
                available=self.is_ready(),
                credit=CHATTERBOX.short,
                attribution=CHATTERBOX.full,
            )
        ]

    def install(self, context: JobContext, option: str | None) -> dict[str, Any]:
        choice = option or next(o.id for o in self._options() if o.recommended)
        if choice not in {o.id for o in self._options()}:
            raise EngineUnavailableError("That install option isn't available on this computer.", code="invalid_option")
        if (blocked := install_blocker()) is not None:
            raise EngineUnavailableError(blocked, code="install_blocked")
        digest = self._require_lock()
        uv = _require_uv()
        self._root.mkdir(parents=True, exist_ok=True)
        ensure_free_space(self._root, ENV_BYTES[choice], self._settings.min_free_disk_mb)
        with self._lock:
            self.close()
            self._marker.unlink(missing_ok=True)
        context.update(0.02, "Installing the Chatterbox runtime (PyTorch). This can take several minutes…", force=True)
        sync_environment(uv, self._project, self._venv, choice, context, update=False)
        context.update(0.4, "Downloading Chatterbox model files…", force=True)
        self._store.install(
            ARTIFACT,
            lambda done, total, name: context.update(
                0.4 + 0.5 * done / total, f"Downloading {name} ({done // MB} / {total // MB} MB)"
            ),
            lambda: context.canceled,
        )
        context.update(0.92, "Loading the model to verify the installation…", force=True)
        loaded = self._verified_load(choice, digest, context)
        write_marker(self._marker, choice, digest, self._venv)
        return {"option": choice, "device": loaded.get("device")}

    def update(self, context: JobContext) -> dict[str, Any]:
        """Re-sync in place and retain the inactive previous marker until the updated runtime loads."""
        choice = self._installed_option()
        if choice is None or not self._python.is_file():
            raise EngineUnavailableError("Install Chatterbox before updating it.", code="engine_not_installed")
        digest = self._require_lock()
        if not self.update_available():
            raise ConflictError("The Chatterbox runtime is already up to date.", code="no_update")
        uv = _require_uv()
        ensure_free_space(self._root, UPDATE_FREE_BYTES, self._settings.min_free_disk_mb)
        previous = self._marker_data()
        with self._lock:
            self._updating = True  # synthesis must not start the worker while uv rewrites its packages
        try:
            self.close()
            context.update(0.02, "Updating the Chatterbox runtime to the latest locked packages…", force=True)
            sync_environment(uv, self._project, self._venv, choice, context, update=True)
            context.update(0.9, "Loading the model to verify the update…", force=True)
            loaded = self._verified_load(choice, digest, context)
            write_marker(self._marker, choice, digest, self._venv, installed_at=previous.get("installedAt"))
        finally:
            with self._lock:
                self._updating = False
        log.info("chatterbox environment updated", extra={"lock_sha256": digest})
        return {"option": choice, "device": loaded.get("device"), "updated": True}

    @override
    def repair(self, context: JobContext) -> dict[str, Any]:
        """Repair the weights and update an outdated runtime before it can be used."""
        if self._runtime_present():
            self._require_lock()
        self.close()
        self._store.install(
            ARTIFACT,
            lambda done, total, name: context.update(
                done / total, f"Downloading {name} ({done // MB} / {total // MB} MB)"
            ),
            lambda: context.canceled,
        )
        if self.update_available():
            self.update(context)
        return {"artifact": ARTIFACT, "repaired": True}

    def _verified_load(self, option: str, digest: str, context: JobContext) -> dict[str, Any]:
        try:
            with self._lock:
                context.check()
                if self._require_lock() != digest:
                    raise EngineUnavailableError(
                        "The Chatterbox dependency lock changed during installation. Retry the installation.",
                        code="engine_runtime_damaged",
                    )
                loaded = self._load(option)
                context.check()
                self._device.failure = None
                return loaded
        except Exception:
            self.close()
            raise

    def uninstall(self) -> None:
        with self._lock:
            self.close()
            self._device.failure = None
            self._device.inference = None
            shutil.rmtree(self._root, ignore_errors=True)
            self._store.remove(ARTIFACT)

    def _worker_argv(self) -> list[str]:
        return worker_argv(self._python, self._project)

    def _ensure_worker(self, option: str | None = None) -> dict[str, Any]:
        with self._lock:
            if self._updating:
                raise EngineUnavailableError(
                    "Chatterbox is being updated. Try again when the update finishes.", code="engine_updating"
                )
            if not self.is_ready():
                self.close()
                if self.update_available():
                    raise EngineUnavailableError(UPDATE_REQUIRED, code="engine_runtime_damaged")
                raise EngineUnavailableError(NOT_INSTALLED, code="engine_not_installed")
            device = option or self._device.target(self._installed_option())
            try:
                return self._load(device)
            except (OSError, WorkerError) as exc:
                if device != "cuda" or option is not None:
                    raise
                self._fallback("worker_start_failed" if isinstance(exc, OSError) else exc.code, "load")
                return self._load("cpu")

    def _initialized_device(self) -> str | None:
        worker = self._worker
        loaded = worker.loaded if worker and worker.running else None
        return loaded.get("device") if loaded else None

    def _load(self, device: str) -> dict[str, Any]:
        """Start or reuse the worker with a specific device; reject ambiguous old worker replies."""
        initialized = self._initialized_device()
        if initialized is not None and initialized != device:
            self.close()
        if self._worker is None:
            runtime_dir = prepare_vc_runtime(Path(sys.executable).parent, self._root)
            env = worker_environment(os.environ, runtime_dir)
            self._worker = WorkerClient(self._worker_argv(), env, self._root, self._idle_seconds())
        loaded = self._worker.loaded_for_call()
        if not loaded:
            try:
                self._phase = "verifying"
                self._store.require_intact(ARTIFACT)
                model_dir = str(self._store.directory(ARTIFACT))
                self._phase = "loading"
                result = self._worker.call("load", LOAD_TIMEOUT_S, modelDir=model_dir, device=device)
            finally:
                self._phase = "idle"
            if result.get("device") != device:
                raise WorkerError("Chatterbox did not initialize the selected device.", code="accelerator_unavailable")
            self._worker.loaded = result
            log.info("chatterbox loaded", extra={"device": device})
            return result
        return loaded

    def _fallback(self, code: str, operation: str) -> None:
        self.close()
        self._device.cuda_failed(code, operation)
        self._device.target(self._installed_option())  # forced CUDA reports the failure instead of switching

    def warm_up(self) -> None:
        """Chatterbox is loaded lazily on first use; warming it would hold GPU memory unnecessarily."""

    def close(self) -> None:
        with self._lock:
            if self._worker is not None:
                self._worker.close()
                self._worker = None
            self._training = False

    def _call(self, op: str, timeout_s: float, **fields: Any) -> dict[str, Any]:
        """Run one worker op, starting the worker (and loading the model) first if needed."""
        with self._lock:
            loaded = self._ensure_worker()
            if self._worker is None:
                raise EngineUnavailableError("Chatterbox could not start.", code="engine_load_failed")
            device = loaded.get("device")
            try:
                reply = self._worker.call(op, timeout_s, **fields)
            except (WorkerProcessError, WorkerAcceleratorError) as exc:
                if op != "synthesize" or device != "cuda" or self._training:
                    raise
                self._fallback(exc.code, op)
                return self._call(op, timeout_s, **fields)
            if op == "synthesize":
                self._device.inference = device
            return reply

    # Chatterbox has no pace control; ``pace`` is accepted because every engine shares one signature.
    @override
    def synthesize(self, text: str, voice: VoiceSpec, pace: float) -> AudioClip:
        styles = dict(voice.styles)
        style = styles.get(voice.style or sentence_style(text)) or styles.get("narration")
        seed = (int(hashlib.sha256(text.encode("utf-8")).hexdigest()[:8], 16) + TAKE_STEP * voice.take) % 2**31
        best, best_ratio = self._attempt(text, voice, style, seed)
        for attempt in range(1, ATTEMPTS):
            if acceptable(best_ratio):
                break
            log.info("implausible clip, generating again", extra={"ratio": best_ratio, "attempt": attempt})
            clip, ratio = self._attempt(text, voice, style, seed + attempt)
            if _distance(ratio) < _distance(best_ratio):
                best, best_ratio = clip, ratio
        return best

    def _attempt(self, text: str, voice: VoiceSpec, style: Path | None, seed: int) -> tuple[AudioClip, float]:
        """One polished clip and how plausible its length is for the text."""
        clip = self._generate(text, voice, style, seed)
        polished = AudioClip(polish(clip.samples, clip.sample_rate), clip.sample_rate)
        return polished, plausibility(polished.samples, polished.sample_rate, text)

    def _generate(self, text: str, voice: VoiceSpec, style: Path | None, seed: int) -> AudioClip:
        output = self._settings.path("tmp") / f"{new_id()}.wav"
        try:
            self._call(
                "synthesize",
                SYNTH_TIMEOUT_S,
                text=text,
                conditioning=str(voice.conditioning_path) if voice.conditioning_path else None,
                style=str(style) if style and voice.conditioning_path else None,
                adapter=str(voice.adapter_path) if voice.adapter_path and voice.conditioning_path else None,
                reference=str(voice.reference_path) if voice.reference_path else None,
                output=str(output),
                seed=seed,
                **DELIVERY["steady" if voice.steady else voice.delivery],
            )
            samples, rate = read_audio(output)
        finally:
            output.unlink(missing_ok=True)
        return AudioClip(samples, rate)

    @override
    def start_tuning(self, takes: Sequence[TuningTake], conditioning: Path, epochs: int, seed: int) -> TuningProgress:
        with self._lock:
            if self._ensure_worker().get("device") != "cuda":
                raise ConflictError(
                    "Fine-tuning needs an NVIDIA graphics card, and voice cloning installed for it.", code="needs_gpu"
                )
            reply = self._call(
                "tune_start",
                STUDIO_TIMEOUT_S,
                takes=[{"path": str(take.path), "text": take.text, "heldOut": take.held_out} for take in takes],
                conditioning=str(conditioning),
                epochs=epochs,
                seed=seed,
            )
            self._training = True
        return TuningProgress(epoch=0, held_out_loss=float(reply["baseLoss"]), best_epoch=0)

    @override
    def tune_epoch(self) -> TuningProgress:
        reply = self._call("tune_epoch", STUDIO_TIMEOUT_S)
        return TuningProgress(
            epoch=int(reply["epoch"]),
            held_out_loss=float(reply["heldOutLoss"]),
            best_epoch=int(reply["bestEpoch"]),
            train_loss=float(reply["trainLoss"]),
        )

    @override
    def save_tuning(self, output: Path) -> TuningProgress:
        reply = self._call("tune_save", STUDIO_TIMEOUT_S, output=str(output))
        epoch = int(reply["epoch"])
        return TuningProgress(epoch=epoch, held_out_loss=float(reply["heldOutLoss"]), best_epoch=epoch)

    @override
    def stop_tuning(self) -> None:
        """Free the worker's training state; nothing to do when the worker isn't running."""
        with self._lock:
            try:
                if self._worker is not None and self._worker.loaded:
                    if self.is_ready():
                        self._worker.call("tune_stop", STUDIO_TIMEOUT_S)
                    else:
                        self.close()
            finally:
                self._training = False


def _distance(ratio: float) -> float:
    """How far a clip's length is from typical for its text, either way (0 is typical)."""
    return abs(math.log(max(ratio, 1e-3)))


def _require_uv() -> str:
    uv = find_uv()
    if uv is None:
        raise EngineUnavailableError("uv was not found. Run `npm run setup` and try again.", code="uv_missing")
    return uv
