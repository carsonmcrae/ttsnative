# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Drive an engine worker subprocess over a JSON-lines stdio protocol.

Scope: Starts the worker with a fixed argv (no shell), serialises requests with a lock, enforces
per-request timeouts, logs only validated failure metadata, restarts after crashes, and stops the
process after an idle period to release GPU/CPU memory.
Does NOT belong: Engine-specific request contents (``chatterbox.py``).
"""

from __future__ import annotations

import itertools
import json
import logging
import queue
import subprocess
import threading
import time
from io import BufferedReader, TextIOWrapper
from pathlib import Path
from typing import Any, cast

from ltts.common import NO_CONSOLE_WINDOW
from ltts.engines.worker_diagnostics import failure_fields
from ltts.errors import SynthesisError

log = logging.getLogger("ltts.worker")
_STOP_WAIT_S = 5.0


class WorkerError(SynthesisError):
    code = "engine_worker_failed"


class WorkerProcessError(WorkerError):
    """The worker exited or timed out, independently of the operation it was running."""


class WorkerAcceleratorError(WorkerError):
    code = "accelerator_out_of_memory"


def _report_failure(operation: str, request_id: int, reply: dict[str, Any]) -> None:
    log.error(
        "voice engine worker request failed",
        extra={"worker_request_id": request_id, **failure_fields(operation, reply)},
    )
    if reply.get("acceleratorMemory") is True:
        raise WorkerAcceleratorError("The voice engine ran out of accelerator memory.")
    if reply.get("acceleratorUnavailable") is True:
        raise WorkerAcceleratorError("The voice engine could not use the accelerator.", code="accelerator_unavailable")
    raise WorkerError("The voice engine reported an error.")


class WorkerClient:
    def __init__(
        self, argv: list[str], env: dict[str, str], cwd: Path, idle_unload_s: float, idle_check_s: float = 15.0
    ):
        self._argv = argv
        self._env = env
        self._cwd = cwd
        self._idle_unload_s = idle_unload_s
        self._idle_check_s = idle_check_s
        self._proc: subprocess.Popen[str] | None = None
        self._replies: queue.Queue[dict[str, Any]] = queue.Queue()
        self._lock = threading.Lock()
        self._ids = itertools.count(1)
        self._last_used = time.monotonic()
        self._closed = threading.Event()
        self.loaded: dict[str, Any] | None = None
        threading.Thread(target=self._idle_watch, name="worker-idle", daemon=True).start()

    @property
    def running(self) -> bool:
        return self._proc is not None and self._proc.poll() is None

    def loaded_for_call(self) -> dict[str, Any] | None:
        """Invalidate a dead process and keep a live one from idling out before the next request."""
        with self._lock:
            self._last_used = time.monotonic()
            if not self.running:
                self.loaded = None
            return self.loaded

    def _start(self) -> None:
        self._replies = queue.Queue()
        # Popen's encoding argument needs Python 3.6; the server requires 3.11.
        # The argv is fixed and built by the server, and no shell is involved.
        # nosemgrep: python.lang.compatibility.python36.python36-compatibility-Popen2
        self._proc = subprocess.Popen(  # noqa: S603
            self._argv,
            cwd=self._cwd,
            env=self._env,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            # Libraries can echo document text or recording paths. Discard stderr at the OS handle.
            stderr=subprocess.DEVNULL,
            text=True,
            encoding="utf-8",
            bufsize=1,
            creationflags=NO_CONSOLE_WINDOW,
        )
        proc = self._proc
        threading.Thread(target=self._read_stdout, args=(proc,), daemon=True).start()

    def _read_stdout(self, proc: subprocess.Popen[str]) -> None:
        stdout = cast("TextIOWrapper[BufferedReader] | None", proc.stdout)
        # Decode each byte line separately so a malformed line cannot consume later replies.
        for line in stdout.buffer if stdout is not None else ():
            try:
                reply = json.loads(line.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                reply = None
            if isinstance(reply, dict):
                self._replies.put(reply)
            else:
                log.warning("worker wrote a non-protocol line to stdout")

    def _ensure_running(self) -> None:
        if self.running:
            return
        if self.loaded:
            self.stop()
            raise WorkerProcessError("The voice engine process stopped unexpectedly.")
        self._start()

    def call(self, op: str, timeout_s: float, **fields: Any) -> dict[str, Any]:
        with self._lock:
            self._ensure_running()
            if self._proc is None or self._proc.stdin is None:
                raise WorkerProcessError("The voice engine process could not be started.")
            request_id = next(self._ids)
            try:
                self._proc.stdin.write(json.dumps({"id": request_id, "op": op, **fields}) + "\n")
                self._proc.stdin.flush()
            except OSError as exc:
                self.stop()
                raise WorkerProcessError("The voice engine process stopped unexpectedly.") from exc
            deadline = time.monotonic() + timeout_s
            while True:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    self.stop()
                    raise WorkerProcessError("The voice engine took too long and was restarted.", code="engine_timeout")
                try:
                    reply = self._replies.get(timeout=min(remaining, 1.0))
                except queue.Empty:
                    if not self.running:
                        log.error(
                            "voice engine worker process crashed",
                            extra={"worker_request_id": request_id, **failure_fields(op, {})},
                        )
                        self.stop()
                        raise WorkerProcessError("The voice engine process crashed. See the server log.") from None
                    continue
                if reply.get("id") == request_id:
                    break
            self._last_used = time.monotonic()
        if not reply.get("ok"):
            _report_failure(op, request_id, reply)
        return reply

    def close(self) -> None:
        """Release the process and its idle watcher when the engine discards this client."""
        self._closed.set()
        with self._lock:
            self.stop()

    def stop(self) -> None:
        proc, self._proc = self._proc, None
        self.loaded = None
        if proc is None or proc.poll() is not None:
            return
        try:
            if proc.stdin is None:
                raise OSError
            proc.stdin.write(json.dumps({"op": "shutdown"}) + "\n")
            proc.stdin.flush()
            proc.wait(timeout=_STOP_WAIT_S)
        except (OSError, subprocess.TimeoutExpired):
            proc.kill()
            try:
                proc.wait(timeout=_STOP_WAIT_S)
            except subprocess.TimeoutExpired:
                log.warning("voice engine worker did not exit after termination")

    def _idle_watch(self) -> None:
        while not self._closed.wait(self._idle_check_s):
            if self._lock.acquire(blocking=False):
                try:
                    if self.running and time.monotonic() - self._last_used > self._idle_unload_s:
                        log.info("stopping idle voice engine worker to free memory")
                        self.stop()
                finally:
                    self._lock.release()
