# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Select the processing device for Chatterbox.
Scope: Precedence, preferences, fallback diagnostics and the last inference device.
Does NOT belong: Worker subprocess management or model inference.

Chatterbox inference preference and runtime status, independent of model and voice storage."""

from __future__ import annotations

import logging
from pathlib import Path

from ltts.engines.base import DevicePreference, EnginePerformance
from ltts.engines.device_preferences import load_device_preference, save_device_preference
from ltts.engines.worker_client import WorkerProcessError
from ltts.errors import EngineUnavailableError

log = logging.getLogger("ltts.engines.chatterbox")
CUDA_REQUIRED = "Install Chatterbox for NVIDIA graphics in Engines & models to use CUDA."
CUDA_FAILED = "Chatterbox could not use NVIDIA acceleration. Check the runtime and available GPU memory, then retry."


class ChatterboxDevice:
    """Engine-owned state. Preference changes and inference hold the engine lock."""

    def __init__(self, path: Path):
        self._path = path
        self.preference = load_device_preference(path)
        self.inference: str | None = None
        self.failure: str | None = None

    def select(self, preference: DevicePreference) -> None:
        save_device_preference(self._path, preference)
        self.preference, self.failure, self.inference = preference, None, None

    def target(self, installed: str | None) -> str:
        if self.preference == "cuda":
            if installed != "cuda":
                raise EngineUnavailableError(CUDA_REQUIRED, code="accelerator_unavailable")
            if self.failure:
                raise EngineUnavailableError(CUDA_FAILED, code="accelerator_unavailable")
            return "cuda"
        return "cuda" if installed == "cuda" and self.preference != "cpu" and not self.failure else "cpu"

    def cuda_failed(self, error_code: str, operation: str) -> None:
        self.inference = None
        # The worker already exhausted its deadline. Retrying on CPU can hold the
        # narration queue for another full load and synthesis and pins future calls to CPU.
        if error_code == "engine_timeout":
            raise WorkerProcessError(
                "Chatterbox timed out on the NVIDIA GPU. Retry playback or check Engines & models.",
                code=f"chatterbox_cuda_{operation}_timeout",
            )
        self.failure = error_code
        log.warning("chatterbox CUDA failed", extra={"failure_code": error_code})

    def info(self, installed: str | None, initialized: str | None) -> EnginePerformance:
        runtime = {"cpu": "PyTorch (CPU build)", "cuda": "PyTorch (CUDA build)"}.get(installed or "")
        notice = None
        if self.failure:
            notice = (
                CUDA_FAILED
                if self.preference == "cuda"
                else "NVIDIA acceleration couldn’t start or stopped working. Chatterbox switched to CPU mode."
            )
        elif self.preference in ("gpu", "cuda") and installed != "cuda":
            notice = CUDA_REQUIRED
        return EnginePerformance(
            preference=self.preference,
            runtime=runtime,
            initialized_device=initialized,
            last_inference_device=self.inference,
            recommendation=(
                "Automatic tries the installed CUDA runtime and uses the CPU if CUDA fails."
                if installed == "cuda"
                else "Automatic uses the CPU with the current installation."
            ),
            notice=notice,
            diagnostic_code=self.failure,
        )
