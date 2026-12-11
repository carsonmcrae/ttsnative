# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify the optional Whisper.cpp build and real recognition on native POSIX CI.

Scope: Host-only installation from verified source and transcription of an upstream sample.
Does NOT belong: Certifying browser or physical microphone capture.
"""

from __future__ import annotations

import platform
import tarfile
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from ltts import dictation, dictation_build


@pytest.mark.inference
@pytest.mark.skipif(platform.system() not in {"Darwin", "Linux"}, reason="Native POSIX host required")
def test_native_source_install_and_recognition(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    monkeypatch.delenv("TTSNATIVE_WHISPER_CLI", raising=False)
    monkeypatch.delenv("TTSNATIVE_WHISPER_CLI_SHA256", raising=False)
    assert client.get("/api/dictation").json()["buildToolsReady"] is True
    installed = client.post("/api/dictation/install")
    assert installed.status_code == 200, installed.json()
    assert installed.json()["setup"] == "source-build"
    archive = tmp_path / "verified-source.tar.gz"
    with httpx.Client(follow_redirects=True, timeout=45) as downloads:
        dictation._download(downloads, dictation_build.SOURCE, archive)
    with tarfile.open(archive, "r:gz") as source:
        sample = source.extractfile(f"{dictation_build._SOURCE_DIR}/samples/jfk.wav")
        assert sample is not None
        audio = sample.read()

    def fail_if_downloaded(*_: object) -> None:
        pytest.fail("Transcription attempted a runtime or model download")

    monkeypatch.setattr(dictation, "_download", fail_if_downloaded)
    response = client.post("/api/dictation/transcribe", content=audio)
    assert response.status_code == 200, response.json()
    assert "what your country can do for you" in response.json()["text"].lower()
