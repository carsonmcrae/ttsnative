# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Exercise the host-only speech transcription path without large model downloads.

Scope: Setup integrity, audio limits, local CLI invocation and transient audio cleanup.
Does NOT belong: Actual installed WebView2 microphone acceptance.
"""

from __future__ import annotations

import hashlib
import io
import subprocess
import wave
import zipfile
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from ltts import dictation
from ltts.container import Services


def test_download_rejects_oversized_or_unverified_assets(tmp_path: Path) -> None:
    src = b"release asset"
    url = "https://example.invalid/asset"
    digest = hashlib.sha256(src).hexdigest()
    path = tmp_path / "asset"
    with httpx.Client(transport=httpx.MockTransport(lambda _: httpx.Response(200, content=src))) as client:
        dictation._download(client, (url, digest, len(src)), path)
        assert path.read_bytes() == src
        with pytest.raises(ValueError, match="size"):
            dictation._download(client, (url, digest, 1), path)
        with pytest.raises(ValueError, match="digest"):
            dictation._download(client, (url, "ignored", len(src)), path)


def test_install_guards_host_cpu_and_retries_failed_setup(
    client: TestClient,
    services: Services,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(dictation.platform, "system", lambda: "Linux")
    assert not dictation._supported()
    assert client.post("/api/dictation/install").status_code == 503
    monkeypatch.setattr(dictation.platform, "system", lambda: "Windows")
    monkeypatch.setattr(dictation.platform, "machine", lambda: "AMD64")
    assert dictation._supported()
    with dictation._WORK:
        assert client.post("/api/dictation/install").status_code == 429
    root = dictation._root(services)
    good = False

    def download(_: httpx.Client, source: tuple[str, str, int], path: Path) -> None:
        if not good:
            raise OSError("No space")
        if source == dictation._RUNTIME:
            with zipfile.ZipFile(path, "w") as fixture:
                for name in (*dictation._FILES, "unneeded.exe"):
                    fixture.writestr("Release/" + name, name)
        else:
            path.write_bytes(b"model")

    monkeypatch.setattr(dictation, "_download", download)
    failed = client.post("/api/dictation/install")
    assert failed.json()["error"]["code"] == "dictation_install_failed"
    assert not root.exists()
    good = True
    installed = client.post("/api/dictation/install")
    assert installed.json() == {"supported": True, "installed": True}
    assert not (root / "unneeded.exe").exists()
    assert client.post("/api/dictation/install").json() == installed.json()


def wav() -> bytes:
    data = io.BytesIO()
    with wave.open(data, "wb") as clip:
        clip.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        clip.writeframes(b"\xff\x00" * 1600)
    return data.getvalue()


def test_missing_component_and_invalid_recording(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(dictation, "_supported", lambda: True)
    assert client.get("/api/dictation").json() == {"supported": True, "installed": False}
    assert client.post("/api/dictation/transcribe", content=wav()).status_code == 503
    root = dictation._root(services)
    root.mkdir(parents=True)
    for name in (*dictation._FILES, dictation._MODEL_NAME):
        (root / name).touch()
    invalid = client.post("/api/dictation/transcribe", content=b"bad WAV")
    assert invalid.json()["error"]["code"] == "dictation_invalid_audio"
    assert invalid.headers["X-Error-ID"].startswith("TTS-")
    assert client.post("/api/dictation/transcribe", content=b"x" * (dictation._MAX_BYTES + 1)).status_code == 413


def test_transcribe_uses_local_arguments_and_removes_temporary_audio(
    client: TestClient,
    services: Services,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(dictation, "_supported", lambda: True)
    root = dictation._root(services)
    root.mkdir(parents=True)
    for name in (*dictation._FILES, dictation._MODEL_NAME):
        (root / name).touch()
    seen: list[Path] = []

    def run(command: list[str], **kwargs: object) -> subprocess.CompletedProcess[bytes]:
        assert command[0] == str(root / "whisper-cli.exe")
        assert "-ng" in command and kwargs["timeout"] == 120
        audio = Path(command[command.index("-f") + 1])
        assert audio.read_bytes() == wav()
        seen.append(audio)
        return subprocess.CompletedProcess(command, 0, stdout=b" Wait here.\n")

    monkeypatch.setattr(dictation.subprocess, "run", run)
    result = client.post("/api/dictation/transcribe", content=wav())
    assert result.json() == {"text": "Wait here."}
    assert len(seen) == 1 and not seen[0].exists()
    with dictation._WORK:
        assert client.post("/api/dictation/transcribe", content=wav()).status_code == 429

    def timeout(*_: object, **__: object) -> None:
        raise subprocess.TimeoutExpired("whisper-cli", 120)

    monkeypatch.setattr(dictation.subprocess, "run", timeout)
    assert client.post("/api/dictation/transcribe", content=wav()).json()["error"]["code"] == (
        "dictation_transcription_failed"
    )
