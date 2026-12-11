# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Exercise the host-only speech transcription path without large model downloads.

Scope: Setup integrity, audio limits, local CLI invocation and transient audio cleanup.
Does NOT belong: Actual installed WebView2 microphone acceptance.
"""

from __future__ import annotations

import hashlib
import io
import json
import shutil
import subprocess
import wave
import zipfile
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from ltts import dictation, dictation_build
from ltts.container import Services


@pytest.fixture
def expected_files(monkeypatch: pytest.MonkeyPatch) -> dict[str, bytes]:
    monkeypatch.setattr(dictation.platform, "system", lambda: "Windows")
    monkeypatch.setattr(dictation.platform, "machine", lambda: "AMD64")
    files = {name: name.encode() for name in dictation._FILES}
    hashes = {name: hashlib.sha256(content).hexdigest() for name, content in files.items()}
    monkeypatch.setattr(dictation, "_FILES", hashes)
    model = b"model"
    url, _, size = dictation._MODEL
    monkeypatch.setattr(dictation, "_MODEL", (url, hashlib.sha256(model).hexdigest(), size))
    return {**files, dictation._MODEL_NAME: model}


@pytest.mark.parametrize("system", ["Darwin", "Linux"])
def test_configured_runtime_uses_verified_model_and_local_cli(
    system: str,
    client: TestClient,
    services: Services,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    expected_files: dict[str, bytes],
) -> None:
    monkeypatch.setattr(dictation.platform, "system", lambda: system)
    monkeypatch.setattr(dictation_build, "toolchain", dict)
    assert client.get("/api/dictation").json() == {
        "supported": True,
        "installed": False,
        "setup": "source-build",
        "buildToolsReady": False,
    }
    monkeypatch.setenv("TTSNATIVE_WHISPER_CLI_SHA256", "0" * 64)
    assert client.get("/api/dictation").json()["setup"] == "configured-runtime"
    assert not dictation._supported()
    cli = tmp_path / "whisper-cli"
    cli.write_bytes(b"verified CLI")
    cli.chmod(0o755)
    monkeypatch.setenv("TTSNATIVE_WHISPER_CLI", str(cli))
    monkeypatch.setenv("TTSNATIVE_WHISPER_CLI_SHA256", "0" * 64)
    assert dictation._configured_runtime() is None
    assert not dictation._supported()
    monkeypatch.setenv("TTSNATIVE_WHISPER_CLI_SHA256", hashlib.sha256(cli.read_bytes()).hexdigest())
    monkeypatch.setattr(dictation.os, "access", lambda *_: False)
    assert dictation._configured_runtime() is None
    monkeypatch.setattr(dictation.os, "access", lambda *_: True)
    assert dictation._configured_runtime() == cli

    def denied(_: Path) -> str:
        raise PermissionError

    with monkeypatch.context() as inaccessible:
        inaccessible.setattr(dictation, "_digest", denied)
        assert dictation._configured_runtime() is None

    def download(_: httpx.Client, source: tuple[str, str, int], path: Path) -> None:
        assert source == dictation._MODEL
        path.write_bytes(expected_files[dictation._MODEL_NAME])

    def run(command: list[str], **kwargs: object) -> subprocess.CompletedProcess[bytes]:
        assert command[0] == str(cli)
        assert kwargs["creationflags"] == 0
        return subprocess.CompletedProcess(command, 0, stdout=b"Local text.")

    monkeypatch.setattr(dictation, "_download", download)
    monkeypatch.setattr(dictation.subprocess, "run", run)
    assert client.post("/api/dictation/install").json() == {
        "supported": True,
        "installed": True,
        "setup": "configured-runtime",
        "buildToolsReady": None,
    }
    assert client.post("/api/dictation/transcribe", content=wav()).json() == {"text": "Local text."}
    cli.write_bytes(b"changed")
    assert client.post("/api/dictation/transcribe", content=wav()).status_code == 503
    monkeypatch.setattr(dictation, "_supported", lambda: True)
    assert client.post("/api/dictation/transcribe", content=wav()).json()["error"]["code"] == (
        "dictation_runtime_unavailable"
    )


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
    expected_files: dict[str, bytes],
) -> None:
    monkeypatch.setattr(dictation.platform, "system", lambda: "Linux")
    monkeypatch.setattr(dictation.platform, "machine", lambda: "ppc64le")
    assert not dictation._supported()
    assert client.post("/api/dictation/install").status_code == 503
    assert client.post("/api/dictation/transcribe", content=wav()).status_code == 503
    monkeypatch.setattr(dictation.platform, "system", lambda: "Windows")
    monkeypatch.setattr(dictation.platform, "machine", lambda: "ARM64")
    assert not dictation._supported()
    assert dictation._configured_runtime() is None
    monkeypatch.setattr(dictation.platform, "machine", lambda: "AMD64")
    assert dictation._supported()
    with dictation._WORK:
        assert client.post("/api/dictation/install").status_code == 429
    root = dictation._root(services)
    root.mkdir(parents=True)
    (root / "whisper.dll").write_bytes(b"damaged")
    outcome = "unavailable"

    def download(_: httpx.Client, source: tuple[str, str, int], path: Path) -> None:
        if outcome == "unavailable":
            raise OSError("No space")
        if source == dictation._RUNTIME:
            with zipfile.ZipFile(path, "w") as fixture:
                for name in (*dictation._FILES, "unneeded.exe"):
                    fixture.writestr("Release/" + name, name)
        else:
            assert outcome != "verified", "expected to reuse the verified model"
            path.write_bytes(b"damaged model")

    monkeypatch.setattr(dictation, "_download", download)
    failed = client.post("/api/dictation/install")
    assert failed.json()["error"]["code"] == "dictation_install_failed"
    assert (root / "whisper.dll").read_bytes() == b"damaged"
    outcome = "corrupted"
    assert client.post("/api/dictation/install").status_code == 503
    assert (root / "whisper.dll").read_bytes() == b"damaged"
    previous = root.with_name(dictation._PREVIOUS_RUNTIME)
    previous.mkdir()
    (previous / dictation._MODEL_NAME).write_bytes(expected_files[dictation._MODEL_NAME])
    outdated = previous / dictation._WINDOWS_CLI
    outdated.write_bytes(b"old executable")
    assert client.get("/api/dictation").json()["installed"] is False
    assert (
        client.post("/api/dictation/transcribe", content=wav()).json()["error"]["code"] == "dictation_install_required"
    )
    outcome = "verified"
    installed = client.post("/api/dictation/install")
    assert installed.json() == {
        "supported": True,
        "installed": True,
        "setup": "windows-package",
        "buildToolsReady": None,
    }
    assert not (root / "unneeded.exe").exists()
    assert all((root / name).read_bytes() == data for name, data in expected_files.items())
    assert outdated.read_bytes() == b"old executable"
    assert client.post("/api/dictation/install").json() == installed.json()


def wav(channels: int = 1) -> bytes:
    data = io.BytesIO()
    with wave.open(data, "wb") as clip:
        clip.setparams((channels, 2, 16000, 0, "NONE", "not compressed"))
        clip.writeframes(b"\xff\x00" * 1600)
    return data.getvalue()


@pytest.mark.parametrize("system,arch", [("Darwin", "arm64"), ("Linux", "x86_64")])
def test_source_install_requires_tools_and_repairs_atomically(
    system: str,
    arch: str,
    client: TestClient,
    services: Services,
    monkeypatch: pytest.MonkeyPatch,
    expected_files: dict[str, bytes],
) -> None:
    monkeypatch.setattr(dictation.platform, "system", lambda: system)
    monkeypatch.setattr(dictation.platform, "machine", lambda: arch)
    monkeypatch.delenv("TTSNATIVE_WHISPER_CLI", raising=False)
    monkeypatch.delenv("TTSNATIVE_WHISPER_CLI_SHA256", raising=False)
    tools = {}
    monkeypatch.setattr(dictation_build, "toolchain", lambda: tools)
    assets = []

    def download(_: httpx.Client, source: tuple[str, str, int], path: Path) -> None:
        assets.append(source)
        path.write_bytes(b"source" if source == dictation_build.SOURCE else expected_files[dictation._MODEL_NAME])

    def build(archive: Path, stage: Path, tools: dict[str, str]) -> None:
        assert archive.read_bytes() == b"source" and tools == {"cmake": "fixture"}
        (stage / dictation_build.CLI).write_bytes(b"built CLI")
        (stage / dictation_build.CLI).chmod(0o755)
        (stage / dictation_build.LICENSE).write_text("MIT", encoding="utf-8")
        (stage / dictation_build.MANIFEST).write_bytes(dictation_build._fingerprint(stage).encode("ascii"))

    monkeypatch.setattr(dictation, "_download", download)
    monkeypatch.setattr(dictation_build, "build_cli", build)
    root = dictation._root(services)
    assert client.get("/api/dictation").json()["buildToolsReady"] is False
    assert client.post("/api/dictation/install").json()["error"]["code"] == "dictation_build_tools_required"
    assert not assets and not root.exists()

    tools["cmake"] = "fixture"
    assert client.get("/api/dictation").json()["buildToolsReady"] is True
    assert client.post("/api/dictation/install").json() == {
        "supported": True,
        "installed": True,
        "setup": "source-build",
        "buildToolsReady": None,
    }
    assert client.get("/api/dictation").json()["installed"] is True
    assert assets == [dictation_build.SOURCE, dictation._MODEL]

    def transcribe(command: list[str], **kwargs: object) -> subprocess.CompletedProcess[bytes]:
        assert command[0] == str(root / dictation_build.CLI) and kwargs["creationflags"] == 0
        return subprocess.CompletedProcess(command, 0, stdout=b"POSIX text.")

    monkeypatch.setattr(dictation.subprocess, "run", transcribe)
    assert client.post("/api/dictation/transcribe", content=wav()).json() == {"text": "POSIX text."}

    model = root / dictation._MODEL_NAME
    model.write_bytes(b"corrupted model")

    def fail_build(*_: object) -> None:
        raise subprocess.CalledProcessError(1, "cmake")

    monkeypatch.setattr(dictation_build, "build_cli", fail_build)
    assert client.post("/api/dictation/install").json()["error"]["code"] == "dictation_build_failed"
    assert (root / dictation_build.CLI).read_bytes() == b"built CLI"
    assert model.read_bytes() == b"corrupted model"


def test_missing_component_and_invalid_recording(
    client: TestClient,
    services: Services,
    monkeypatch: pytest.MonkeyPatch,
    expected_files: dict[str, bytes],
) -> None:
    monkeypatch.setattr(dictation, "_supported", lambda: True)
    assert client.get("/api/dictation").json() == {
        "supported": True,
        "installed": False,
        "setup": "windows-package",
        "buildToolsReady": None,
    }
    assert client.post("/api/dictation/transcribe", content=wav()).status_code == 503
    root = dictation._root(services)
    root.mkdir(parents=True)
    for name, data in expected_files.items():
        (root / name).write_bytes(data)
    invalid = client.post("/api/dictation/transcribe", content=b"bad WAV")
    assert invalid.json()["error"]["code"] == "dictation_invalid_audio"
    assert invalid.headers["X-Error-ID"].startswith("TTS-")
    assert client.post("/api/dictation/transcribe", content=wav(2)).status_code == 400
    assert client.post("/api/dictation/transcribe", content=b"x" * (dictation._MAX_BYTES + 1)).status_code == 413


def test_transcribe_uses_local_arguments_and_removes_temporary_audio(
    client: TestClient,
    services: Services,
    monkeypatch: pytest.MonkeyPatch,
    expected_files: dict[str, bytes],
) -> None:
    monkeypatch.setattr(dictation, "_supported", lambda: True)
    root = dictation._root(services)
    root.mkdir(parents=True)
    for name, data in expected_files.items():
        (root / name).write_bytes(data)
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
    runtime = root / "whisper-cli.exe"
    runtime.write_bytes(b"unverified executable")
    rejected = client.post("/api/dictation/transcribe", content=wav())
    assert rejected.json()["error"]["code"] == "dictation_install_required"
    assert len(seen) == 1
    runtime.write_bytes(expected_files[runtime.name])

    def timeout(*_: object, **__: object) -> None:
        raise subprocess.TimeoutExpired("whisper-cli", 120)

    monkeypatch.setattr(dictation.subprocess, "run", timeout)
    assert client.post("/api/dictation/transcribe", content=wav()).json()["error"]["code"] == (
        "dictation_transcription_failed"
    )


def _desktop_library_fixture(tmp_path: Path, condition: str, monkeypatch: pytest.MonkeyPatch) -> dict[str, bytes]:
    runtime = tmp_path / "installed" / "python"
    runtime.mkdir(parents=True)
    monkeypatch.setattr(dictation.sys, "executable", str(runtime / "ttsnative-backend.exe"))
    libraries = {name: f"bundled {name}".encode() for name in dictation._WINDOWS_RUNTIME_DLLS}
    for name, data in libraries.items():
        (runtime / name).write_bytes(data)
    manifest = runtime.parent / "runtime-manifest.json"
    manifest_files = [{"name": name, "sha256": hashlib.sha256(data).hexdigest()} for name, data in libraries.items()]
    if condition == "duplicate manifest entry":
        manifest_files.append(manifest_files[0])
    if condition == "missing manifest entry":
        manifest_files.pop()
    manifest.write_text(json.dumps({"cppRuntime": {"files": manifest_files}}), encoding="utf-8")
    openmp = runtime / "vcomp140.dll"
    if condition == "missing DLL":
        openmp.unlink()
    if condition == "replaced DLL":
        openmp.write_bytes(b"replacement")
    linked = {"linked manifest": manifest, "linked DLL": openmp}.get(condition)
    original_is_symlink = Path.is_symlink
    monkeypatch.setattr(Path, "is_symlink", lambda path: path == linked or original_is_symlink(path))
    return libraries


@pytest.mark.parametrize(
    "condition",
    [
        "ready",
        "missing DLL",
        "replaced DLL",
        "linked DLL",
        "changed Whisper copy",
        "duplicate manifest entry",
        "missing manifest entry",
        "linked manifest",
    ],
)
def test_windows_desktop_stages_verified_whisper_with_app_local_libraries(
    condition: str,
    client: TestClient,
    services: Services,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    expected_files: dict[str, bytes],
) -> None:
    libraries = _desktop_library_fixture(tmp_path, condition, monkeypatch)
    monkeypatch.setenv("GGML_BACKEND_PATH", str(tmp_path / "unverified.dll"))
    monkeypatch.setattr(services.settings, "agent_kind", "desktop")
    root = dictation._root(services)
    root.mkdir(parents=True)
    for name, data in expected_files.items():
        (root / name).write_bytes(data)

    original_copy = shutil.copyfile
    staged: list[Path] = []

    def copy(source: Path, destination: Path) -> Path:
        staged.append(destination.parent)
        result = original_copy(source, destination)
        if condition == "changed Whisper copy" and source.name == "ggml-cpu-x64.dll":
            destination.write_bytes(b"modified")
        return result

    monkeypatch.setattr(dictation.shutil, "copyfile", copy)
    launched: list[Path] = []

    def run(command: list[str], **options: object) -> subprocess.CompletedProcess[bytes]:
        program = Path(command[0])
        launched.append(program)
        assert program.parent == options["cwd"] == staged[0]
        assert program != root / program.name
        assert isinstance(options["env"], dict)
        assert all(name.upper() not in {"PATH", "GGML_BACKEND_PATH"} for name in options["env"])
        assert {p.name: p.read_bytes() for p in program.parent.iterdir()} == {
            **libraries,
            **{name: expected_files[name] for name in dictation._FILES},
        }
        assert Path(command[command.index("-m") + 1]) == root / dictation._MODEL_NAME
        assert Path(command[command.index("-f") + 1]).read_bytes() == wav()
        return subprocess.CompletedProcess(command, 0, stdout=b"App-local libraries worked.")

    monkeypatch.setattr(dictation.subprocess, "run", run)
    result = client.post("/api/dictation/transcribe", content=wav())
    if condition == "ready":
        assert result.json() == {"text": "App-local libraries worked."}
        assert len(launched) == 1
    else:
        assert result.json()["error"]["code"] == "dictation_runtime_incomplete"
        assert not launched
    assert all(not destination.parent.exists() for destination in staged)
    assert {p.name: p.read_bytes() for p in root.iterdir()} == expected_files


@pytest.mark.parametrize(
    ("setup", "status", "desktop", "code", "message"),
    [
        ("windows-package", -1073741515, True, "dictation_runtime_load_failed", "reinstall TTSNative"),
        ("windows-package", 3221225781, False, "dictation_runtime_load_failed", "Visual C++"),
        ("windows-package", 1, True, "dictation_transcription_failed", "shorter recording"),
        ("source-build", 3221225781, False, "dictation_transcription_failed", "shorter recording"),
    ],
)
def test_recognizer_exit_reports_only_the_process_status(
    setup: dictation.Setup,
    status: int,
    desktop: bool,
    code: str,
    message: str,
    caplog: pytest.LogCaptureFixture,
) -> None:
    failure = subprocess.CalledProcessError(status, "private path", stderr=b"private recording")
    result = dictation._transcription_failure(failure, setup, desktop=desktop)
    assert result.code == code
    assert message in result.message
    assert caplog.records[-1].__dict__["exit_status"] == f"0x{status & 0xFFFFFFFF:08X}"
    assert "private" not in caplog.text
    assert "private" not in result.message


@pytest.mark.parametrize("previous", [True, False])
def test_activation_restores_old_files_if_move_fails(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    previous: bool,
) -> None:
    root = tmp_path / "dictation"
    if previous:
        root.mkdir()
        (root / "marker").write_bytes(b"old")
    stage = tmp_path / "scratch" / "verified"
    stage.mkdir(parents=True)
    rename = Path.rename

    def fail_stage(path: Path, target: Path) -> Path:
        if path == stage:
            raise OSError("Locked destination")
        return rename(path, target)

    monkeypatch.setattr(Path, "rename", fail_stage)
    with pytest.raises(OSError, match="Locked destination"):
        dictation._activate(stage, root)
    if previous:
        assert (root / "marker").read_bytes() == b"old"
    else:
        assert not root.exists()
        monkeypatch.setattr(Path, "rename", rename)
        dictation._activate(stage, root)
        assert root.is_dir()


def test_expected_artifact_must_be_a_regular_file(tmp_path: Path, expected_files: dict[str, bytes]) -> None:
    for name, data in expected_files.items():
        path = tmp_path / name
        if name == "whisper-cli.exe":
            path.mkdir()
        else:
            path.write_bytes(data)
    assert not dictation._installed(tmp_path)
