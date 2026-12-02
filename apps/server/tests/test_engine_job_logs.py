# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify readable, privacy-preserving diagnostics for optional engine jobs.

Scope: Real registry/JobManager success, failure and cancellation with test engines and captured logs.
Does NOT belong: Model downloads, engine binaries, or the browser's diagnostic console.
"""

from __future__ import annotations

import logging
from threading import Event

import pytest

from conftest import FakeEngine
from ltts.container import Services
from ltts.errors import AppError
from ltts.jobs import JobContext, JobManager, JobStatus
from ltts.logging_setup import KeyValueFormatter

_ENGINE_LOG = "ltts.engines.registry"
_SECRET = "https://files.example/private?token=private-token C:/private/voice.wav"


def engine_records(jobs: JobManager, job_id: str, caplog: pytest.LogCaptureFixture) -> list[logging.LogRecord]:
    for _ in range(20):
        seen = jobs.changes(job_id)
        records = [r for r in caplog.records if r.name == _ENGINE_LOG and r.__dict__.get("job_id") == job_id]
        if len(records) >= 2:
            return records
        jobs.wait_for_change(job_id, seen, 0.25)
    pytest.fail("engine job did not emit its final state")


@pytest.mark.parametrize("operation", ["install", "update", "repair"])
def test_engine_job_logs_its_operation_and_success(
    operation: str, services: Services, engines: dict[str, FakeEngine], caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, logger=_ENGINE_LOG)
    engine = engines["chatterbox"]
    engine.update_available = True
    engine.damaged = ["private-model-file"]
    start = {"install": lambda engine_id: services.engines.install(engine_id, "private-option"),
             "update": services.engines.update, "repair": services.engines.repair}[operation]  # fmt: skip
    job = start(engine.id)

    observed = engine_records(services.jobs, job.id, caplog)
    assert [(r.__dict__["engine"], r.__dict__["operation"], r.__dict__["status"]) for r in observed] == [
        (engine.id, operation, "running"), (engine.id, operation, "succeeded"),
    ]  # fmt: skip
    assert all(r.levelno == logging.INFO and "error_code" not in r.__dict__ for r in observed)
    assert services.jobs.get(job.id).status == JobStatus.SUCCEEDED
    report = "\n".join(KeyValueFormatter().format(record) for record in observed)
    assert job.id in report and "private-model-file" not in report and "private-option" not in report


@pytest.mark.parametrize(("kind", "logged_code"), [
    ("download_failed", "download_failed"), ("private-code", "engine_job_failed"), (None, "internal_error"),
])  # fmt: skip
def test_engine_job_logs_a_classified_failure_without_private_details(
    kind: str | None,
    logged_code: str,
    services: Services,
    engines: dict[str, FakeEngine],
    caplog: pytest.LogCaptureFixture,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def fail(_context: JobContext, _option: str | None) -> None:
        if kind is None:
            raise RuntimeError(_SECRET)
        raise AppError(_SECRET, code=kind, details={"file": "private voice"})

    caplog.set_level(logging.INFO, logger=_ENGINE_LOG)
    monkeypatch.setattr(engines["chatterbox"], "install", fail)
    job = services.engines.install("chatterbox", "private-option")
    started, ended = engine_records(services.jobs, job.id, caplog)

    assert started.__dict__["status"] == "running" and started.levelno == logging.INFO
    assert ended.__dict__["status"] == "failed" and ended.levelno == logging.WARNING
    assert ended.__dict__["error_code"] == logged_code
    report = "\n".join(KeyValueFormatter().format(record) for record in caplog.records)
    assert all(private not in report for private in ("private-token", "voice.wav", "private voice", "private-code"))
    assert all(r.exc_info is None for r in caplog.records)
    stored = services.jobs.get(job.id)
    assert stored.status == JobStatus.FAILED and stored.error_code == (kind or "internal_error")


def test_repeated_engine_requests_share_one_log_lifecycle_on_cancel(
    services: Services,
    engines: dict[str, FakeEngine],
    caplog: pytest.LogCaptureFixture,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    started, release = Event(), Event()

    def wait_for_cancel(context: JobContext, _option: str | None) -> None:
        started.set()
        assert release.wait(5)
        context.check()

    caplog.set_level(logging.INFO, logger=_ENGINE_LOG)
    monkeypatch.setattr(engines["chatterbox"], "install", wait_for_cancel)
    job = services.engines.install("chatterbox", "default")
    try:
        assert started.wait(5)
        assert services.engines.install("chatterbox", "cpu").id == job.id
        assert services.engines.update("chatterbox").id == job.id
        services.jobs.cancel(job.id)
    finally:
        release.set()

    records = engine_records(services.jobs, job.id, caplog)
    assert [(r.__dict__["operation"], r.__dict__["status"]) for r in records] == [
        ("install", "running"), ("install", "canceled"),
    ]  # fmt: skip
    assert services.jobs.get(job.id).status == JobStatus.CANCELED
