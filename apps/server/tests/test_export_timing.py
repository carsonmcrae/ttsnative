# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify elapsed time and chapter and queue estimates independently of engine speed.

Scope: A deterministic clock, different chapter lengths, waiting work, resume and final assembly.
Does NOT belong: Scheduling or file generation.
"""

from __future__ import annotations

import threading

import pytest
from fastapi.testclient import TestClient

from conftest import FakeEngine, wait_job
from export_support import document, hook, request
from ltts.exports import capacity, timing
from ltts.exports.assemble import Row
from ltts.exports.models import ExportRequest
from ltts.exports.timing import ExportTimer
from ltts.jobs import JobOut, JobStatus


def test_estimates_follow_section_changes_and_ignore_reused_audio(monkeypatch: pytest.MonkeyPatch) -> None:
    now = 100
    monkeypatch.setattr(timing, "monotonic", lambda: now)
    rows = [
        Row(index, section, "x" * length, "sentence")
        for index, (section, length) in enumerate([(2, 6), (2, 6), (2, 18), (4, 30)])
    ]
    timer = ExportTimer("current", rows, 1)
    now += 2
    timer.advance(rows[0], 2, reused=True)
    warmup = timer.snapshot([])
    assert warmup.chapter == 3 and warmup.elapsed_s == 2
    assert warmup.chapter_remaining_s is None and warmup.queue_remaining_s is None

    # One second of audio took ten seconds to generate. Two remain here and three in chapter five.
    now += 10
    timer.advance(rows[1], 2, reused=False)
    now += 1
    progress = timer.snapshot([])
    assert progress.elapsed_s == 13 and progress.chapter_remaining_s == 19
    assert progress.queue_remaining_s == 49

    req = ExportRequest(document_id="book", voice_id="voice", pace=2, captions=True)
    waiting = JobOut(
        id="waiting",
        kind="export",
        status=JobStatus.QUEUED,
        progress=0.48,
        message="",
        result=None,
        error_code=None,
        created_at="",
        updated_at="",
        payload=req.model_dump(by_alias=True),
    )
    assert timer.snapshot([waiting]).queue_remaining_s is None
    waiting.payload["estimatedBytes"] = capacity.footprint(rows[1:3], req)
    # 24 characters at double speed plus two fixed pauses makes two seconds, half already generated.
    assert timer.snapshot([waiting]).queue_remaining_s == 59
    now += 19
    timer.advance(rows[2], 4, reused=False)
    later = timer.snapshot([])
    assert later.chapter == 5 and later.chapter_remaining_s == later.queue_remaining_s == 30
    now += 30
    timer.advance(rows[3], None, reused=False)
    assembly = timer.snapshot([])
    assert assembly.chapter is None and assembly.elapsed_s == 62
    assert assembly.chapter_remaining_s is None and assembly.queue_remaining_s is None


def test_queue_reports_the_running_export_only_until_it_stops(
    client: TestClient, engines: dict[str, FakeEngine]
) -> None:
    started, release = threading.Event(), threading.Event()

    def wait_on_second(n: int, _text: str) -> None:
        if n == 2:
            started.set()
            release.wait(10)

    hook(engines["kokoro"], wait_on_second)
    job = client.post("/api/exports", json=request(document(client))).json()
    try:
        assert started.wait(5)
        current = client.get("/api/exports/queue").json()["timing"]
        assert current["jobId"] == job["id"] and current["chapter"] == 1
        assert current["queueRemainingS"] >= current["chapterRemainingS"] > 0
        assert client.post(f"/api/exports/{job['id']}/pause").status_code == 202
    finally:
        release.set()
    assert wait_job(client, job["id"])["status"] == "paused"
    assert client.get("/api/exports/queue").json()["timing"] is None
