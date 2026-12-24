# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Correlate API and browser references to a bounded local file.

Scope: Restart persistence, validation, write failures and log rotation.
Does NOT belong: Desktop recovery or the GitHub form.
"""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
from threading import Event

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from lan_support import FakeListener, paired, phone
from ltts import error_log
from ltts.app import create_app
from ltts.config import Settings
from ltts.container import Services
from ltts.errors import EngineUnavailableError

PATH = "/api/system/error-references"
HEADERS = {"X-LTTS-Client": "web"}
BROWSER = {"id": "TTS-0123456789abcdef", "source": "page", "code": "unexpected"}
NARRATION = {"id": "TTS-23456789abcdef01", "source": "runtime", "code": "playback_error"}
PRIVATE = r"Synthetic title, transcript, C:\Users\fixture-user\recording.wav, LAN=192.168.1.10 token=fake-secret"


def test_gpu_timeout_reference_records_only_safe_phase(settings: Settings) -> None:
    app = create_app(settings)

    @app.get("/api/test-timeout")
    def timeout() -> None:
        raise EngineUnavailableError("Timed out", code="chatterbox_cuda_load_timeout", details={"path": PRIVATE})

    with TestClient(app) as client:
        response = client.get("/api/test-timeout")
        log_file = settings.resolved_data_dir / "logs" / "error-references.log"
        entry = log_file.read_text(encoding="utf-8")
        assert f"id={response.headers['X-Error-ID']} source=server code=chatterbox_cuda_load_timeout" in entry
        assert PRIVATE not in entry


def test_shared_log_keeps_browser_and_server_references_across_app_restart(settings: Settings) -> None:
    settings = settings.model_copy(update={"build_version": "2.5.0-dev.19+private-branch.sha"})
    app = create_app(settings)

    @app.get("/api/test-unexpected")
    def unexpected() -> None:
        raise RuntimeError(PRIVATE)

    @app.get("/api/test-unavailable")
    def unavailable() -> None:
        raise EngineUnavailableError("This fixture's engine is unavailable.")

    @app.get("/api/test-http-error")
    def http_error() -> None:
        raise HTTPException(502, PRIVATE)

    with TestClient(app, headers=HEADERS, raise_server_exceptions=False) as client:
        responses = [client.get(f"/api/test-{name}") for name in ("unexpected", "unavailable", "http-error")]
        assert [response.status_code for response in responses] == [500, 503, 502]
        assert PRIVATE not in responses[0].text
        for entry in (BROWSER, NARRATION):
            assert client.post(PATH, json=entry).status_code == 204

    with TestClient(create_app(settings)) as restarted:
        assert restarted.get("/api/health").status_code == 200
        log_file = settings.resolved_data_dir / "logs" / "error-references.log"
        lines = log_file.read_text(encoding="utf-8").splitlines()

    expected = [
        (responses[0].headers["x-error-id"], "server", "internal_error"),
        (responses[1].headers["x-error-id"], "server", "http_503"),
        (responses[2].headers["x-error-id"], "server", "http_502"),
        (BROWSER["id"], "page", "unexpected"),
        (NARRATION["id"], "runtime", "playback_error"),
    ]
    assert len({reference for reference, _, _ in expected}) == len(lines) == 5
    for line, (reference, source, code) in zip(lines, expected, strict=True):
        timestamp, payload = line.split(" ", 1)
        assert datetime.fromisoformat(timestamp).utcoffset() is not None
        assert payload == f"id={reference} source={source} code={code} version=2.5.0-dev.19"


def test_client_references_reject_private_fields_and_return_a_retryable_write_failure(
    settings: Settings,
    tmp_path: Path,
) -> None:
    blocked = tmp_path / "not-a-directory"
    blocked.write_text("untouched")
    config = settings.model_copy(update={"error_log_dir": blocked})
    with TestClient(create_app(config), headers=HEADERS) as client:
        for key in ("title", "id", "code", "source"):
            result = client.post(PATH, json={**BROWSER, key: PRIVATE})
            assert result.status_code == 422 and PRIVATE not in result.text
        short_private_code = "synthetic_secret"
        result = client.post(PATH, json={**BROWSER, "code": short_private_code})
        assert result.status_code == 422 and short_private_code not in result.text
        assert client.post(PATH, json=BROWSER).status_code == 503
        assert client.get("/api/health").status_code == 200
        del client.headers["X-LTTS-Client"]
        assert client.post(PATH, json=BROWSER).status_code == 403
    assert blocked.read_text() == "untouched"


def test_error_log_rotation_keeps_only_the_latest_two_files(
    settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    directory = tmp_path / "test-logs"
    config = settings.model_copy(update={"error_log_dir": directory, "build_version": "unknown private build"})
    monkeypatch.setattr(error_log, "_MAX_SIZE", 115)
    for number in range(2):
        assert error_log.append_reference(config, f"TTS-{number:016x}", "runtime", "unexpected")
    replayed = "TTS-0000000000000000"
    assert error_log.append_reference(config, replayed, "page", "unexpected")
    assert replayed in (directory / "error-references.previous.log").read_text()
    assert replayed not in (directory / "error-references.log").read_text()
    assert error_log.append_reference(config, "TTS-0000000000000002", "runtime", "unexpected")
    current = (directory / "error-references.log").read_text()
    previous = (directory / "error-references.previous.log").read_text()
    assert "id=TTS-0000000000000002" in current and "version=dev" in current
    assert "id=TTS-0000000000000001" in previous
    assert "id=TTS-0000000000000000" not in current + previous


def test_concurrent_retries_keep_one_row_and_restart_does_not_duplicate_it(settings: Settings) -> None:
    with TestClient(create_app(settings), headers=HEADERS) as client, ThreadPoolExecutor(6) as threads:
        submissions = [BROWSER, NARRATION, BROWSER, BROWSER, NARRATION, BROWSER]
        assert list(threads.map(lambda entry: client.post(PATH, json=entry).status_code, submissions)) == [204] * 6

    with TestClient(create_app(settings), headers=HEADERS) as restarted:
        assert restarted.post(PATH, json=BROWSER).status_code == 204

    journal = (settings.resolved_data_dir / "logs" / "error-references.log").read_text()
    assert all(journal.count(entry["id"]) == 1 for entry in (BROWSER, NARRATION))


def test_oversize_reference_is_rejected_with_or_without_content_length(client: TestClient) -> None:
    payload = b'{"code":"' + b"x" * 700 + b'"}'
    assert client.post(PATH, content=payload, headers={"Content-Type": "application/json"}).status_code == 413
    streamed = client.post(
        PATH, content=iter([payload[:350], payload[350:]]), headers={"Content-Type": "application/json"}
    )
    assert streamed.status_code == 413


def test_reference_burst_is_limited_without_blocking_other_paired_devices(
    client: TestClient, services: Services
) -> None:
    services.lan.listener = FakeListener()  # type: ignore[assignment]
    device = paired(client, services)
    assert device.post(PATH, json=BROWSER, headers={"Origin": "http://other.invalid"}).status_code == 403
    for _ in range(16):
        assert device.post(PATH, json=BROWSER).status_code == 204
    exhausted = device.post(PATH, json=BROWSER)
    assert exhausted.status_code == 429 and int(exhausted.headers["Retry-After"]) > 0
    assert device.get("/api/health").status_code == 200

    for number in range(51, 55):
        other = phone(client, f"192.168.1.{number}")
        code = services.lan.codes.new().code
        assert other.post("/api/lan/pair", json={"code": code, "name": "Other phone"}).status_code == 201
        if number == 54:
            assert other.post(PATH, json=BROWSER).status_code == 429
        else:
            for _ in range(16):
                assert other.post(PATH, json={**BROWSER, "id": f"TTS-{number:016x}"}).status_code == 204
    recorded = (services.settings.resolved_data_dir / "logs" / "error-references.log").read_text()
    assert len(recorded.splitlines()) == 4


def test_waiting_for_a_journal_write_does_not_block_narration(
    settings: Settings,
    services: Services,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    started, release = Event(), Event()

    def slow_write(*_: object) -> bool:
        started.set()
        return release.wait(5)

    monkeypatch.setattr(error_log, "append_reference", slow_write)
    with (
        TestClient(create_app(settings, services=services), headers=HEADERS) as client,
        ThreadPoolExecutor(1) as worker,
    ):
        pending = worker.submit(client.post, PATH, json=NARRATION)
        try:
            assert started.wait(3)
            doc = client.post("/api/documents/text", json={"title": "Fixture", "text": "The ferry arrived."})
            assert doc.status_code == 201
            audio = client.get(f"/api/documents/{doc.json()['id']}/segments/0/audio?voice=kokoro:alpha")
            assert audio.status_code == 200 and audio.headers["content-type"] == "audio/wav"
            assert not pending.done()
        finally:
            release.set()
        assert pending.result().status_code == 204
