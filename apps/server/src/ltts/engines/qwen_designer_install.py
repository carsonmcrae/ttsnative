# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Install Qwen Voice Designer as an optional, isolated, verified runtime.

Scope: Platform requirements, pinned downloads, offline package installation and atomic activation.
Does NOT belong: Voice creation, model execution or deleting saved voice profiles.
"""

from __future__ import annotations

import json
import os
import platform
import re
import shutil
import subprocess
import sys
from collections.abc import Mapping
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

from ltts.common import NO_CONSOLE_WINDOW, ensure_free_space, new_id
from ltts.config import Settings
from ltts.engines.chatterbox_env import PYTHON_INSTALL_DIR, find_uv, read_marker, tree_bytes
from ltts.engines.device_policy import install_blocker
from ltts.engines.qwen_designer_artifacts import (
    BUILD_REQUIREMENTS,
    DOWNLOAD_BYTES,
    ENGINE_ID,
    MODEL_DOWNLOAD_BYTES,
    MODEL_HOSTS,
    MODELS,
    PACK_REVISION,
    PACK_REVISION_ALIASES,
    PYTHON_VERSION,
    REQUIREMENTS,
    STAGING_BYTES,
    TOKENIZER_WEIGHTS,
    WHEEL_HOSTS,
    WHEELS,
)
from ltts.engines.qwen_designer_worker import MIN_COMPUTE_CAPABILITY, MIN_VRAM_MIB
from ltts.engines.worker_launch import prepare_vc_runtime, worker_environment
from ltts.errors import AppError, EngineUnavailableError
from ltts.hardware import detect_gpus
from ltts.jobs import JobContext
from ltts.modelstore.store import MARKER, ModelStore

_FOLDER = re.compile(r"runtime-[a-f0-9]{32}\Z")
_PYTHON = Path("runtime/Scripts/python.exe")
_WORKER = Path(__file__).with_name("qwen_designer_worker.py")


def _linked(path: Path) -> bool:
    return path.is_symlink() or path.is_junction()


def designer_worker_environment(base: Mapping[str, str], dlls: Path, cache: Path) -> dict[str, str]:
    """Run Qwen offline without inheriting alternate Hugging Face or Transformers caches."""
    env = worker_environment(
        {
            key: value
            for key, value in base.items()
            if not key.upper().startswith(("HF_", "HUGGINGFACE_", "TRANSFORMERS_"))
        },
        dlls,
    )
    env.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1", HF_HOME=str(cache))
    return env


def _verify_layout(models: ModelStore, model: str) -> None:
    """Allow only the installed manifest and the regular files the checkpoint declares."""
    folder = models.directory(model)
    files = {folder / MARKER, *(folder / item.name for item in models.artifact(model).files)}
    directories = {folder, *(parent for file in files for parent in file.parents if folder in parent.parents)}
    if not _linked(models.root):
        for directory in sorted(directories):  # Check each parent before looking inside a child directory.
            if _linked(directory) or not directory.is_dir():
                break
            if any(
                _linked(file) or (file not in directories and (file not in files or not file.is_file()))
                for file in directory.iterdir()
            ):
                break
        else:
            return
    raise EngineUnavailableError(
        "The Voice Designer model contains unexpected files or links. Repair it in Settings → Engines & models.",
        code="engine_runtime_damaged",
    )


def _run(command: list[str], env: dict[str, str], working: Path, context: JobContext, failure: str) -> None:
    # The fixed command uses the app's pinned uv or its checked local Python. All inference runs offline.
    # nosemgrep: python.lang.compatibility.python36.python36-compatibility-Popen2
    with subprocess.Popen(  # noqa: S603
        command,
        cwd=working,
        env=env,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        creationflags=NO_CONSOLE_WINDOW,
    ) as process:
        try:
            while True:
                context.check()
                try:
                    code = process.wait(timeout=0.5)
                except subprocess.TimeoutExpired:
                    continue
                if code != 0:
                    raise EngineUnavailableError(failure, code="designer_install_failed")
                return
        finally:
            if process.poll() is None:
                process.kill()


def _compatible() -> str | None:
    if platform.system() != "Windows" or platform.machine().lower() not in ("amd64", "x86_64"):
        return "Voice Designer currently installs on Windows x64 with supported NVIDIA graphics."
    if install_blocker():
        return "Windows S mode prevents the separate Voice Designer runtime from running."
    incomplete = False
    for gpu in detect_gpus():
        if gpu.vendor != "NVIDIA":
            continue
        capability, driver, memory = gpu.cuda_compute_capability, gpu.nvidia_driver_major, gpu.memory_mb
        if capability is None or driver is None or memory is None:
            incomplete = True
            continue
        if capability >= MIN_COMPUTE_CAPABILITY and driver >= 560 and memory >= MIN_VRAM_MIB:
            return None
    if incomplete:
        return (
            "Voice Designer could not verify NVIDIA compute capability, driver version, or total VRAM. "
            "Update or reinstall the NVIDIA driver, then restart TTSNative so it can check again."
        )
    return "Voice Designer needs NVIDIA Ampere or newer, driver 560 or newer, and at least 5 GB of VRAM."


class QwenDesignerPack:
    download_bytes = DOWNLOAD_BYTES
    disk_bytes = STAGING_BYTES

    def __init__(self, settings: Settings):
        self.root = settings.resolved_engines_dir / ENGINE_ID
        self._reserve_mb = settings.min_free_disk_mb
        self._marker = self.root / "active.json"
        self._verified_models: dict[Path, ModelStore] = {}

    def blocked_reason(self) -> str | None:
        return _compatible()

    def _active(self, *, current: bool = False) -> Path | None:
        if _linked(self.root) or _linked(self._marker):
            return None
        record = read_marker(self._marker)
        if current:
            revision = record.get("revision")
            if not isinstance(revision, str) or (revision != PACK_REVISION and revision not in PACK_REVISION_ALIASES):
                return None
        name = record.get("folder")
        if not isinstance(name, str) or not _FOLDER.fullmatch(name):
            return None
        candidate = self.root / name
        return None if _linked(candidate) else candidate

    def _models(self, runtime: Path) -> ModelStore:
        if runtime not in self._verified_models:
            store = ModelStore(runtime / "models", reserve_mb=self._reserve_mb)
            store.artifacts = MODELS.copy()
            store.allowed_hosts = MODEL_HOSTS
            self._verified_models[runtime] = store
        return self._verified_models[runtime]

    def runtime(self) -> Path | None:
        active = self._active(current=True)
        if active is None or any(_linked(active / part) for part in (_PYTHON, *_PYTHON.parents)):
            return None
        if not (active / _PYTHON).is_file():
            return None
        models = self._models(active)
        try:
            for model in MODELS:
                _verify_layout(models, model)
        except EngineUnavailableError:
            return None
        return active if all(models.is_installed(model) and not models.damage(model) for model in MODELS) else None

    def update_available(self) -> bool:
        return self._active() is not None and self._active(current=True) is None

    def needs_repair(self) -> bool:
        return self._marker.is_file() and self.runtime() is None

    def verify(self, runtime: Path, model: str) -> None:
        # Hash the exact model files again before each new worker load, even after a same-size edit.
        self._verified_models.pop(runtime, None)
        store = self._models(runtime)
        _verify_layout(store, model)
        if not store.is_installed(model):
            raise EngineUnavailableError(
                "The Voice Designer model needs to be reinstalled.", code="engine_not_installed"
            )
        store.require_intact(model)

    def installed_bytes(self) -> int:
        if self._active() is None:
            return 0
        size = read_marker(self._marker).get("installedBytes", 0)
        return size if isinstance(size, int) and size >= 0 else 0

    def install(self, context: JobContext) -> dict[str, Any]:
        self._require_owned_root()
        active = self.runtime()
        if active is not None:
            try:
                for model in MODELS:
                    self.verify(active, model)
            except AppError:
                pass  # Explicit reinstall can replace an active pack with a damaged model layout.
            else:
                return {"engine": ENGINE_ID}
        if reason := self.blocked_reason():
            raise EngineUnavailableError(reason, code="accelerator_unavailable")
        uv = find_uv()
        if not uv:
            raise EngineUnavailableError("The TTSNative runtime installer is unavailable.", code="uv_not_found")
        self.root.mkdir(parents=True, exist_ok=True)
        ensure_free_space(self.root, STAGING_BYTES, self._reserve_mb)
        earlier = self._active()
        candidate = self.root / f"runtime-{new_id()}"
        candidate.mkdir()
        pending = self._marker.with_suffix(".pending")
        try:
            self._install_models(candidate, context)
            for model in MODELS:
                _verify_layout(self._models(candidate), model)
            self._install_runtime(uv, candidate, context)
            context.check()
            marker = {"folder": candidate.name, "revision": PACK_REVISION, "installedBytes": tree_bytes(candidate)}
            pending.write_text(json.dumps(marker), encoding="utf-8")
            pending.replace(self._marker)
        finally:
            pending.unlink(missing_ok=True)
            if self._active() != candidate:
                self._remove(candidate)
        if earlier is not None:
            self._remove(earlier)
        return {"engine": ENGINE_ID}

    def _install_models(self, candidate: Path, context: JobContext) -> None:
        store = self._models(candidate)
        for model in MODELS:
            (store.directory(model) / "speech_tokenizer").mkdir(parents=True)
        store.install(
            "VoiceDesign",
            lambda done, _total, _file: context.update(
                0.68 * done / MODEL_DOWNLOAD_BYTES, "Downloading the voice design model…"
            ),
            lambda: context.canceled,
        )
        source = store.file_path("VoiceDesign", TOKENIZER_WEIGHTS)
        target = store.file_path("Base", TOKENIZER_WEIGHTS)
        shutil.copyfile(source, target)
        offset = MODELS["VoiceDesign"].total_bytes - source.stat().st_size
        store.install(
            "Base",
            lambda done, _total, _file: context.update(
                0.68 * (offset + done) / MODEL_DOWNLOAD_BYTES, "Downloading the reading model…"
            ),
            lambda: context.canceled,
        )

    def _install_runtime(self, uv: str, candidate: Path, context: JobContext) -> None:
        with TemporaryDirectory(prefix="designer-runtime-", dir=self.root) as temporary:
            scratch = Path(temporary)
            wheel_store = ModelStore(scratch / "downloads", reserve_mb=self._reserve_mb)
            wheel_store.artifacts = {WHEELS.id: WHEELS}
            wheel_store.allowed_hosts = WHEEL_HOSTS
            wheel_store.install(
                WHEELS.id,
                lambda done, total, _file: context.update(
                    0.68 + 0.20 * done / total, "Downloading the verified local runtime…"
                ),
                lambda: context.canceled,
            )
            wheel_store.require_intact(WHEELS.id)
            env = {key: value for key, value in os.environ.items() if not key.startswith("UV_")}
            env.update(
                UV_PYTHON_INSTALL_DIR=str(PYTHON_INSTALL_DIR), UV_CACHE_DIR=str(scratch / "cache"), UV_NO_PROGRESS="1"
            )
            command = [uv, "--no-config"]
            context.update(0.89, "Preparing an isolated Python environment…", force=True)
            _run(
                [*command, "venv", "--managed-python", "--python", PYTHON_VERSION, str(candidate / "runtime")],
                env,
                scratch,
                context,
                "Could not prepare the Voice Designer Python environment.",
            )
            lock = scratch / "requirements.txt"
            build = scratch / "build.txt"
            lock.write_text("\n".join(item.line() for item in REQUIREMENTS) + "\n", encoding="utf-8")
            build.write_text(
                "\n".join(item.line() for item in REQUIREMENTS if item.name in BUILD_REQUIREMENTS) + "\n",
                encoding="utf-8",
            )
            common = [
                "--python",
                str(candidate / _PYTHON),
                "--offline",
                "--no-index",
                "--find-links",
                str(wheel_store.directory(WHEELS.id)),
                "--require-hashes",
            ]
            context.update(0.93, "Installing the verified packages offline…", force=True)
            _run(
                [*command, "pip", "install", *common, "--no-deps", "-r", str(build)],
                env,
                scratch,
                context,
                "Could not install Voice Designer's pinned build packages.",
            )
            _run(
                [*command, "pip", "sync", *common, "--no-build-isolation", str(lock)],
                env,
                scratch,
                context,
                "Could not install Voice Designer's pinned runtime packages.",
            )
            context.update(0.98, "Checking the isolated NVIDIA runtime…", force=True)
            try:
                dlls = prepare_vc_runtime(Path(sys.executable).parent, candidate)
            except EngineUnavailableError as exc:
                raise EngineUnavailableError(
                    "Voice Designer could not prepare its Visual C++ runtime.", code=exc.code
                ) from None
            probe_env = designer_worker_environment(env, dlls, scratch / "hf-cache")
            _run(
                [str(candidate / _PYTHON), "-I", "-X", "utf8", str(_WORKER), "--probe"],
                probe_env,
                scratch,
                context,
                "Voice Designer could not initialize the NVIDIA runtime. Check the driver and available GPU memory.",
            )

    def _remove(self, runtime: Path) -> None:
        self._verified_models.pop(runtime, None)
        if (
            runtime.parent == self.root
            and _FOLDER.fullmatch(runtime.name)
            and not runtime.is_symlink()
            and not runtime.is_junction()
        ):
            shutil.rmtree(runtime, ignore_errors=True)

    def uninstall(self) -> None:
        self._require_owned_root()
        active = self._active()
        self._marker.unlink(missing_ok=True)
        if active is not None:
            self._remove(active)

    def _require_owned_root(self) -> None:
        if _linked(self.root):
            raise EngineUnavailableError(
                "The Voice Designer installation folder is a link.", code="engine_runtime_damaged"
            )
