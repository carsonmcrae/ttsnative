# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Correlate API and browser references to a bounded local file.

Scope: Restart persistence, validation, write failures and log rotation.
Does NOT belong: Desktop recovery or the GitHub form.
"""

from datetime import datetime
from pathlib import Path

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from ltts import error_log
from ltts.app import create_app
from ltts.config import Settings
from ltts.errors import EngineUnavailableError

PATH = "/api/system/error-references"
HEADERS = {"X-LTTS-Client": "web"}
BROWSER = {"id": "TTS-0123456789abcdef", "source": "page", "code": "unexpected"}
NARRATION = {"id": "TTS-23456789abcdef01", "source": "runtime", "code": "playback_error"}
PRIVATE = r"Synthetic title, transcript, C:\Users\fixture-user\recording.wav, LAN=192.168.1.10 token=fake-secret"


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
        assert client.post(PATH, json=BROWSER).status_code == 503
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
    for number in range(3):
        assert error_log.append_reference(config, f"TTS-{number:016x}", "runtime", "unexpected")
    current = (directory / "error-references.log").read_text()
    previous = (directory / "error-references.previous.log").read_text()
    assert "id=TTS-0000000000000002" in current and "version=dev" in current
    assert "id=TTS-0000000000000001" in previous
    assert "id=TTS-0000000000000000" not in current + previous
