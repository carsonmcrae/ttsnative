# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Edge-case tests for the worker protocol client that a well-behaved worker never triggers.

Scope: Discarding private worker stderr, a process that could not be started, a pipe that
breaks while a request is written, stale replies from an abandoned request, and stopping workers
that have no stdin, ignore the shutdown request or have already exited. A forced shutdown waits for
process exit so the worker's open files can be removed.
Does NOT belong: Normal round trips, crashes, timeouts and idle unloading (test_engines_cli.py).
"""

from __future__ import annotations

import logging
import subprocess
import sys
from collections.abc import Iterator
from pathlib import Path

import pytest

from ltts.engines.worker_client import WorkerAcceleratorError, WorkerClient, WorkerError, WorkerProcessError

FAKE_WORKER = Path(__file__).with_name("fake_worker.py")


class Pipe:
    def __init__(self, *, broken: bool = False) -> None:
        self.broken = broken
        self.written: list[str] = []

    def write(self, text: str) -> None:
        if self.broken:
            raise BrokenPipeError
        self.written.append(text)

    def flush(self) -> None:
        return None


class FakeProcess:
    def __init__(self, stdin: Pipe | None, *, running: bool = True, ignores_shutdown: bool = False) -> None:
        self.stdin = stdin
        self._running = running
        self._ignores_shutdown = ignores_shutdown
        self.killed = False

    def poll(self) -> int | None:
        return None if self._running else 0

    def wait(self, timeout: float) -> int:
        if self._running and self._ignores_shutdown:
            raise subprocess.TimeoutExpired("worker", timeout)
        self._running = False
        return 0

    def kill(self) -> None:
        self.killed = True
        self._running = False


@pytest.fixture
def client(tmp_path: Path) -> Iterator[WorkerClient]:
    worker = WorkerClient([sys.executable, "-I", str(FAKE_WORKER)], {}, tmp_path, idle_unload_s=60)
    yield worker
    worker.stop()


def test_private_worker_stderr_is_discarded_without_logging(
    client: WorkerClient, caplog: pytest.LogCaptureFixture, capfd: pytest.CaptureFixture[str]
) -> None:
    with caplog.at_level(logging.DEBUG, logger="ltts.worker"):
        assert client.call("private-stderr", 5)["ok"]
    assert not caplog.records
    assert client._proc is not None and client._proc.stderr is None
    assert "private passage" not in capfd.readouterr().err


def test_worker_failure_is_logged_at_normal_levels_without_private_reply_or_request_fields(
    client: WorkerClient, caplog: pytest.LogCaptureFixture
) -> None:
    private = r"private passage from C:\people\original recording.wav"
    client._proc = FakeProcess(Pipe())  # type: ignore[assignment]
    client._replies.put(
        {
            "id": 1,
            "ok": False,
            "error": "PermissionError",
            "errno": 13,
            "winerror": 5,
            "frames": [{"module": "chatterbox.tts_turbo", "line": 157, "filename": private}],
            "message": private,
            "filename": private,
        }
    )
    with caplog.at_level(logging.INFO, logger="ltts.worker"), pytest.raises(WorkerError) as failed:
        client.call("load", 1, text=private)
    assert failed.value.message == "The voice engine reported an error." and failed.value.details == {}
    [record] = caplog.records
    assert record.levelno == logging.ERROR and record.worker_request_id == 1
    assert (record.operation, record.error_type, record.errno, record.winerror) == ("load", "PermissionError", 13, 5)
    assert record.frames == ["chatterbox.tts_turbo(157)"]
    assert private not in repr(record.__dict__) and private not in str(failed.value)


def test_a_worker_that_could_not_start_is_reported(client: WorkerClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(client, "_start", lambda: None)
    with pytest.raises(WorkerError, match="could not be started"):
        client.call("ping", 1)


@pytest.mark.parametrize(
    ("field", "code"),
    [
        ("acceleratorMemory", "accelerator_out_of_memory"),
        ("acceleratorUnavailable", "accelerator_unavailable"),
    ],
)
def test_reports_recoverable_accelerator_failure(client: WorkerClient, field: str, code: str) -> None:
    client._proc = FakeProcess(Pipe())  # type: ignore[assignment]
    client._replies.put({"id": 1, "ok": False, field: True})
    with pytest.raises(WorkerAcceleratorError) as error:
        client.call("synthesize", 1)
    assert error.value.code == code


def test_non_boolean_accelerator_marker_is_a_regular_failure(client: WorkerClient) -> None:
    client._proc = FakeProcess(Pipe())  # type: ignore[assignment]
    client._replies.put({"id": 1, "ok": False, "acceleratorUnavailable": "true"})
    with pytest.raises(WorkerError) as error:
        client.call("synthesize", 1)
    assert type(error.value) is WorkerError


def test_loaded_worker_dying_between_preparation_and_call_is_reported(client: WorkerClient) -> None:
    process = FakeProcess(Pipe())
    client._proc = process  # type: ignore[assignment]
    client.loaded = {"device": "cuda"}
    assert client.loaded_for_call() == {"device": "cuda"}
    process.kill()
    with pytest.raises(WorkerProcessError, match="stopped unexpectedly"):
        client.call("synthesize", 1)
    assert client.loaded is None and client._proc is None


def test_a_broken_pipe_while_sending_stops_the_worker(client: WorkerClient) -> None:
    process = FakeProcess(Pipe(broken=True))
    client._proc = process  # type: ignore[assignment]
    with pytest.raises(WorkerError, match="stopped unexpectedly"):
        client.call("ping", 1)
    assert process.killed and client._proc is None


def test_stale_replies_from_abandoned_requests_are_skipped(client: WorkerClient) -> None:
    assert client.call("ping", 10)["ok"]
    client._replies.put({"id": 999, "ok": False, "error": "LateReply"})  # from a request that timed out
    reply = client.call("ping", 10)
    assert reply["ok"] and reply["op"] == "ping"


@pytest.mark.parametrize(
    ("process", "killed", "shutdown_sent"),
    [
        (FakeProcess(None), True, False),  # no stdin to ask it to stop
        (FakeProcess(Pipe(), ignores_shutdown=True), True, True),
        (FakeProcess(Pipe()), False, True),  # stops when asked
        (FakeProcess(Pipe(), running=False), False, False),  # already exited
    ],
)
def test_stop_asks_politely_then_kills(
    client: WorkerClient, process: FakeProcess, killed: bool, shutdown_sent: bool
) -> None:
    client._proc = process  # type: ignore[assignment]
    client.loaded = {"device": "cpu"}
    client.stop()
    assert process.killed is killed and client.loaded is None and client._proc is None
    assert bool(process.stdin and process.stdin.written) is shutdown_sent


def test_forced_stop_waits_for_the_worker_to_exit_before_returning(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    output = tmp_path / "unfinished.wav"
    script = """
import json, sys, time
with open(sys.argv[1], 'wb') as audio:
    audio.write(b'synthetic output')
    audio.flush()
    for line in sys.stdin:
        request = json.loads(line)
        if request['op'] == 'shutdown':
            time.sleep(30)
        else:
            print(json.dumps({'id': request['id'], 'ok': True}), flush=True)
"""
    worker = WorkerClient([sys.executable, "-I", "-c", script, str(output)], {}, tmp_path, idle_unload_s=60)
    try:
        assert worker.call("ping", 5)["ok"]
        proc = worker._proc
        assert proc is not None
        wait_for_exit = proc.wait

        def expire_grace_period(timeout: float | None = None) -> int:
            # Skip the graceful wait without replacing process termination or the final wait.
            monkeypatch.setattr(proc, "wait", wait_for_exit)
            raise subprocess.TimeoutExpired("worker", timeout)

        if sys.platform == "win32":
            with pytest.raises(PermissionError):
                output.unlink()
        monkeypatch.setattr(proc, "wait", expire_grace_period)
        try:
            worker.stop()
            assert proc.returncode is not None
        finally:
            if proc.poll() is None:
                proc.kill()
            wait_for_exit(timeout=5)
    finally:
        worker.close()


def test_stop_warns_if_the_killed_worker_does_not_exit_promptly(
    client: WorkerClient, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    process = FakeProcess(Pipe(), ignores_shutdown=True)

    def delayed_kill() -> None:
        process.killed = True

    monkeypatch.setattr(process, "kill", delayed_kill)
    client._proc = process  # type: ignore[assignment]
    client.stop()
    assert process.killed and caplog.messages == ["voice engine worker did not exit after termination"]
