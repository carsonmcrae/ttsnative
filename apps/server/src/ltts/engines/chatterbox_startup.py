# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Track Chatterbox cold loads and persist the local idle policy.

Scope: Verification, loading phases, worker reuse and idle timeout changes.
Does NOT belong: Choosing a device or overriding the integrity check.
"""

from __future__ import annotations

import logging
import threading
from collections.abc import Callable
from typing import Any, Literal, cast

from ltts.config import Settings
from ltts.engines.device_preferences import read_preference, save_device_preference
from ltts.engines.worker_client import WorkerClient, WorkerError
from ltts.errors import ConflictError
from ltts.modelstore.store import ModelStore

log = logging.getLogger("ltts.engines.chatterbox")
LOAD_TIMEOUT_S = 600.0
IdleChoice = Literal["default", "30", "60"]
LoadPhase = Literal["idle", "verifying", "loading", "ready"]


class WorkerStartup:
    def __init__(self, settings: Settings, lock: threading.RLock, worker: Callable[[], WorkerClient | None]):
        self._settings = settings
        self._lock = lock
        self._current = worker
        self._phase: LoadPhase = "idle"
        self._idle_path = settings.path() / "chatterbox-idle"
        saved = read_preference(self._idle_path)
        self.idle_choice: IdleChoice = cast(IdleChoice, saved) if saved in ("30", "60") else "default"

    @property
    def phase(self) -> LoadPhase:
        # The synthesis lock can be held for minutes. Status must never wait for it.
        if self._phase != "idle":
            return self._phase
        worker = self._current()
        return "ready" if worker and worker.running and worker.loaded else "idle"

    def idle_seconds(self) -> float:
        if self.idle_choice == "default":
            return self._settings.clone_worker_idle_unload_s
        return int(self.idle_choice) * 60

    def set_idle(self, choice: IdleChoice) -> None:
        if not self._lock.acquire(blocking=False):
            raise ConflictError("Try again when Chatterbox finishes working.", code="engine_busy")
        try:
            save_device_preference(self._idle_path, choice)
            self.idle_choice = choice
            worker = self._current()
            if worker is not None:
                worker.idle_unload_s = self.idle_seconds()
        finally:
            self._lock.release()

    def load(self, worker: WorkerClient, store: ModelStore, artifact: str, device: str) -> dict[str, Any]:
        loaded = worker.loaded_for_call()
        if not loaded:
            try:
                self._phase = "verifying"
                store.require_intact(artifact)
                model_dir = str(store.directory(artifact))
                self._phase = "loading"
                result = worker.call("load", LOAD_TIMEOUT_S, modelDir=model_dir, device=device)
            finally:
                self._phase = "idle"
            if result.get("device") != device:
                raise WorkerError("Chatterbox did not initialize the selected device.", code="accelerator_unavailable")
            worker.loaded = result
            log.info("chatterbox loaded", extra={"device": device})
            return result
        return loaded
