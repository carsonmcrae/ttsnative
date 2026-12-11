# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Run offline speech recognition with an optional verified Whisper.cpp download.

Scope: Host-only setup, bounded audio input, transient WAV files and CPU transcription.
Does NOT belong: Browser microphone capture, transcript persistence or remote recognition.
"""

from __future__ import annotations

import hashlib
import io
import logging
import os
import platform
import shutil
import subprocess
import sys
import tarfile
import tempfile
import wave
import zipfile
from pathlib import Path
from threading import Lock
from typing import Literal

import httpx
from fastapi import APIRouter, Depends, Request
from pydantic import Field
from starlette.concurrency import run_in_threadpool

from ltts import dictation_build
from ltts.common import NO_CONSOLE_WINDOW, ApiModel
from ltts.container import ServicesDep
from ltts.dictation_build import digest as _digest
from ltts.engines.worker_launch import BASE_VC_RUNTIME_DLLS
from ltts.errors import AppError, BusyError, EngineUnavailableError, PayloadTooLargeError
from ltts.storage_router import require_host

_RUNTIME = (
    "https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip",
    "ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b",
    10_000_000,
)
# The official b5907 Windows build identifies itself as Whisper.cpp 1.9.6.
WINDOWS_WHISPER_COMMIT = "5eaee0cc9024eb9e9a99469199920c8b7f5cb9ec"
_MODEL = (
    "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin",
    "a03779c86df3323075f5e796cb2ce5029f00ec8869eee3fdfb897afe36c6d002",
    150_000_000,
)
_WINDOWS_CLI = "whisper-cli.exe"
_FILES = {
    _WINDOWS_CLI: "5d6dfed3346283b7deda6059540903c9fcffb438bdb9691dbbef8703215e74ab",
    "whisper.dll": "9b97c86cc0980bf630c673916b2ab7a3f8f591bc8ed59361210d21d111b61e79",
    "ggml.dll": "854b3c776bf7b5dfe12dc64206a81fece241582d49adff87346b934e1f006361",
    "ggml-base.dll": "8d39c07aa87336605b9f635a620dca54717a05ee469a0a8360a98548c13f79f0",
    "ggml-cpu-alderlake.dll": "ad8f82b0844638d32ae3430164253c2959c6ced3df91dfe537bf4a4659a78192",
    "ggml-cpu-cannonlake.dll": "ee77279108cabd969f343d59e1b276cd4865e253fd9a95ff2964a3ffc8deb1e1",
    "ggml-cpu-cascadelake.dll": "5fc36128c3fd4bdd9695a15a6fb107f0ddae8dfdfff5ebeb2c164cb86fab6c44",
    "ggml-cpu-haswell.dll": "4f73242546d21ac9d969d7f0b65b59425b6735f200a282217e4bcdb1241b7412",
    "ggml-cpu-icelake.dll": "0c81fb0c1eb667d16704db6769746452204765948e0acccf5a4ac0c24d48de87",
    "ggml-cpu-sandybridge.dll": "7359322839c10611644a5f4905ae2bf94727f0d75199f7952c0156bbc07428a4",
    "ggml-cpu-skylakex.dll": "1677c24c9dfc47e78af1a23151c39d7275198bc6195c6d3c6b303ab845527d48",
    "ggml-cpu-sse42.dll": "12750ca1f363f89aac65897eec07e263f529fd4935d0ee12922663c7904b95e2",
    "ggml-cpu-x64.dll": "c693e520294a5c4c664676d32a5adbd4dd4afc737abd7f722299833d46807ad1",
}
_MODEL_NAME = "ggml-base.en.bin"
_PREVIOUS_RUNTIME = "dictation-whisper-v1.8.3"
_SAMPLE_RATE = 16_000
_MAX_SECONDS = 60
_MAX_BYTES = _MAX_SECONDS * _SAMPLE_RATE * 2 + 64
_WORK = Lock()
_WINDOWS_RUNTIME_DLLS = (*BASE_VC_RUNTIME_DLLS, "vcomp140.dll")
_WINDOWS_LOADER_FAILURES = {0xC000007B, 0xC0000135, 0xC0000139}
log = logging.getLogger("ltts.dictation")
router = APIRouter(prefix="/api/dictation", tags=["offline dictation"], dependencies=[Depends(require_host)])
Setup = Literal["windows-package", "source-build", "configured-runtime", "unsupported"]


class DictationStatus(ApiModel):
    supported: bool
    installed: bool
    setup: Setup
    build_tools_ready: bool | None = None


class Transcript(ApiModel):
    text: str


class _DesktopLibrary(ApiModel):
    name: str
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")


class _DesktopCppRuntime(ApiModel):
    files: list[_DesktopLibrary]


class _DesktopRuntimeManifest(ApiModel):
    cpp_runtime: _DesktopCppRuntime


def _root(services: ServicesDep) -> Path:
    return services.settings.resolved_models_dir / "dictation-whisper-v1.9.6"


def _supported() -> bool:
    setup = _setup()
    return setup != "unsupported" and (setup != "configured-runtime" or _configured_runtime() is not None)


def _managed_runtime() -> bool:
    return platform.system() == "Windows" and platform.machine().upper() in {"AMD64", "X86_64"}


def _setup() -> Setup:
    if _managed_runtime():
        return "windows-package"
    if platform.system() in {"Darwin", "Linux"}:
        if "TTSNATIVE_WHISPER_CLI" in os.environ or "TTSNATIVE_WHISPER_CLI_SHA256" in os.environ:
            return "configured-runtime"
        if platform.machine().upper() in {"AMD64", "X86_64", "ARM64", "AARCH64"}:
            return "source-build"
    return "unsupported"


def _configured_runtime() -> Path | None:
    """macOS/Linux hosts can opt into an administrator-provisioned, digest-pinned CLI."""
    if platform.system() not in {"Darwin", "Linux"}:
        return None
    raw = os.environ.get("TTSNATIVE_WHISPER_CLI", "")
    digest = os.environ.get("TTSNATIVE_WHISPER_CLI_SHA256", "").lower()
    path = Path(raw)
    if not path.is_absolute() or len(digest) != 64:
        return None
    try:
        if path.is_symlink() or not path.is_file() or not os.access(path, os.X_OK):
            return None
        return path if _digest(path) == digest else None
    except OSError:
        return None


def _installed(root: Path) -> bool:
    setup = _setup()
    expected = {_MODEL_NAME: _MODEL[1]}
    if setup == "windows-package":
        expected.update(_FILES)
    names = set(expected)
    if setup == "source-build":
        names.update(dictation_build.FILES)
    try:
        if root.is_symlink() or root.is_junction() or {entry.name for entry in root.iterdir()} != names:
            return False
        for name, digest in expected.items():
            path = root / name
            if path.is_symlink() or not path.is_file():
                return False
            if _digest(path) != digest:
                return False
    except OSError:
        return False
    return setup != "source-build" or dictation_build.verified_cli(root) is not None


@router.get("")
def dictation_status(services: ServicesDep) -> DictationStatus:
    supported = _supported()
    setup = _setup()
    installed = supported and _installed(_root(services))
    tools_ready = bool(dictation_build.toolchain()) if setup == "source-build" and not installed else None
    return DictationStatus(supported=supported, installed=installed, setup=setup, build_tools_ready=tools_ready)


def _download(client: httpx.Client, source: tuple[str, str, int], path: Path) -> None:
    url, digest, limit = source
    hasher = hashlib.sha256()
    size = 0
    with client.stream("GET", url) as response, path.open("wb") as output:
        response.raise_for_status()
        for chunk in response.iter_bytes():
            size += len(chunk)
            if size > limit:
                raise ValueError("Unexpected download size")
            hasher.update(chunk)
            output.write(chunk)
    if hasher.hexdigest() != digest:
        raise ValueError("Download did not match upstream digest")


def _reuse_model(previous: Path, destination: Path) -> bool:
    if previous.is_symlink() or previous.is_junction():
        return False
    model = previous / _MODEL_NAME
    try:
        if model.is_symlink() or not model.is_file() or model.stat().st_size > _MODEL[2]:
            return False
        _copy_verified_part(model, destination, _MODEL[1])
    except OSError:
        return False
    return True


def _prepare_install(stage: Path, setup: Setup, tools: dict[str, str], previous: Path) -> None:
    archive = stage.parent / "whisper.zip"
    with httpx.Client(follow_redirects=True, timeout=45) as client:
        if setup == "windows-package":
            _download(client, _RUNTIME, archive)
        if setup == "source-build":
            source_archive = stage.parent / "whisper-source.tar.gz"
            _download(client, dictation_build.SOURCE, source_archive)
            dictation_build.build_cli(source_archive, stage, tools)
        if not _reuse_model(previous, stage / _MODEL_NAME):
            _download(client, _MODEL, stage / _MODEL_NAME)
    if setup == "windows-package":
        with zipfile.ZipFile(archive) as packaged:
            for name in _FILES:
                with packaged.open(f"Release/{name}") as source, (stage / name).open("wb") as target:
                    shutil.copyfileobj(source, target)


@router.post("/install")
def install_dictation(services: ServicesDep) -> DictationStatus:
    if not _supported():
        raise EngineUnavailableError(
            "Set up a verified Whisper.cpp runtime on this computer before downloading the dictation model.",
            code="dictation_runtime_unavailable",
        )
    root = _root(services)
    setup = _setup()
    if not _WORK.acquire(blocking=False):
        raise BusyError("Dictation is already setting up or transcribing on this computer.")
    try:
        if _installed(root):
            return DictationStatus(supported=True, installed=True, setup=setup)
        tools = dictation_build.toolchain() if setup == "source-build" else {}
        if setup == "source-build" and not tools:
            raise EngineUnavailableError(
                "Install CMake, make and a C/C++ toolchain on the host, then retry.",
                code="dictation_build_tools_required",
            )
        root.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=root.parent) as scratch:
            stage = Path(scratch) / "verified"
            stage.mkdir()
            _prepare_install(stage, setup, tools, root.with_name(_PREVIOUS_RUNTIME))
            if not _installed(stage):
                raise ValueError("Installed assets did not verify")
            _activate(stage, root)
    except subprocess.SubprocessError as error:
        raise EngineUnavailableError(
            "Whisper.cpp could not build on this host. Check the installed build tools, then retry.",
            code="dictation_build_failed",
        ) from error
    except (httpx.HTTPError, OSError, ValueError, KeyError, tarfile.TarError, zipfile.BadZipFile) as error:
        raise EngineUnavailableError(
            "Couldn’t install offline dictation. Check your internet connection and free disk space, then retry.",
            code="dictation_install_failed",
        ) from error
    finally:
        _WORK.release()
    return DictationStatus(supported=True, installed=True, setup=setup)


def _activate(stage: Path, root: Path) -> None:
    previous = stage.with_name("previous")
    had_previous = root.exists() or root.is_symlink()
    if had_previous:
        root.rename(previous)
    try:
        stage.rename(root)
    except OSError:
        if had_previous:
            previous.rename(root)
        raise


def _validate_audio(data: bytes) -> None:
    try:
        with wave.open(io.BytesIO(data), "rb") as audio:
            if (
                (audio.getnchannels(), audio.getsampwidth(), audio.getframerate()) != (1, 2, _SAMPLE_RATE)
                or not 0 < audio.getnframes() <= _MAX_SECONDS * _SAMPLE_RATE
                or len(audio.readframes(audio.getnframes())) != 2 * audio.getnframes()
            ):
                raise ValueError("Invalid audio format")
    except (EOFError, ValueError, wave.Error) as error:
        raise AppError(
            "Couldn’t read that recording. Try the microphone again.", code="dictation_invalid_audio"
        ) from error


def _copy_verified_part(source: Path, destination: Path, expected_digest: str) -> None:
    if source.is_symlink():
        raise OSError("Refusing a linked dictation runtime file")
    shutil.copyfile(source, destination)
    if _digest(destination) != expected_digest:
        raise OSError("Staged dictation runtime file failed verification")


def _desktop_library_hashes(desktop_runtime: Path) -> dict[str, str]:
    manifest = desktop_runtime.parent / "runtime-manifest.json"
    if manifest.is_symlink():
        raise OSError("Refusing a linked desktop runtime manifest")
    with manifest.open("rb") as stream:
        libraries = _DesktopRuntimeManifest.model_validate_json(stream.read(64 * 1024)).cpp_runtime.files
    hashes = {library.name: library.sha256 for library in libraries}
    if len(hashes) != len(libraries):
        raise ValueError("Duplicate desktop runtime file in manifest")
    return hashes


def _stage_windows_cli(root: Path, scratch: Path, desktop_runtime: Path) -> Path:
    """Keep the DLLs beside Whisper, including for packaged apps where PATH is ignored."""
    runtime = scratch / "runtime"
    runtime.mkdir()
    try:
        hashes = _desktop_library_hashes(desktop_runtime)
        for name in _WINDOWS_RUNTIME_DLLS:
            _copy_verified_part(desktop_runtime / name, runtime / name, hashes[name])
        for name, digest in _FILES.items():
            _copy_verified_part(root / name, runtime / name, digest)
    except (OSError, KeyError, ValueError) as error:
        raise EngineUnavailableError(
            "Windows dictation files are incomplete. Update or reinstall TTSNative, then try again.",
            code="dictation_runtime_incomplete",
        ) from error
    return runtime / _WINDOWS_CLI


def _transcription_failure(
    error: OSError | subprocess.SubprocessError | UnicodeError,
    setup: Setup,
    *,
    desktop: bool,
) -> EngineUnavailableError:
    if isinstance(error, subprocess.CalledProcessError):
        status = error.returncode & 0xFFFFFFFF
        log.warning("Whisper exited while transcribing", extra={"exit_status": f"0x{status:08X}"})
        if setup == "windows-package" and status in _WINDOWS_LOADER_FAILURES:
            recovery = (
                "Update or reinstall TTSNative, then try again."
                if desktop
                else "Install or repair the Microsoft Visual C++ x64 Redistributable, then try again."
            )
            return EngineUnavailableError(
                f"Windows couldn’t load an offline dictation library. {recovery}",
                code="dictation_runtime_load_failed",
            )
    else:
        log.warning("Whisper could not finish transcription", extra={"failure_type": type(error).__name__})
    return EngineUnavailableError(
        "Local transcription failed. Retry with a shorter recording.", code="dictation_transcription_failed"
    )


def _transcribe(root: Path, data: bytes, desktop_runtime: Path | None) -> Transcript:
    setup = _setup()
    if not _WORK.acquire(blocking=False):
        raise BusyError("Wait for the current dictation request to finish, then retry.")
    try:
        executable: Path | None
        if setup == "windows-package":
            executable = root / _WINDOWS_CLI
        elif setup == "source-build":
            executable = root / dictation_build.CLI
        else:
            executable = _configured_runtime()
        if executable is None:
            raise EngineUnavailableError(
                "The configured offline dictation runtime is unavailable or failed verification.",
                code="dictation_runtime_unavailable",
            )
        if not _installed(root):
            raise EngineUnavailableError(
                "Offline dictation files are missing or damaged. "
                "Click Dictate, then Download offline dictation to repair them.",
                code="dictation_install_required",
            )
        _validate_audio(data)
        with tempfile.TemporaryDirectory(prefix="ttsnative-dictation-") as scratch:
            scratch_root = Path(scratch)
            workdir = root
            excluded_environment = {"GGML_BACKEND_PATH"}
            if setup == "windows-package" and desktop_runtime is not None:
                executable = _stage_windows_cli(root, scratch_root, desktop_runtime)
                workdir = executable.parent
                excluded_environment.add("PATH")
            environment = {
                name: value for name, value in os.environ.items() if name.upper() not in excluded_environment
            }
            audio = scratch_root / "speech.wav"
            audio.write_bytes(data)
            command = [
                str(executable),
                "-m",
                str(root / _MODEL_NAME),
                "-f",
                str(audio),
                "-l",
                "en",
                "-ng",
                "-nt",
                "-np",
                "-t",
                "4",
            ]
            # The verified executable receives fixed arguments without a shell.
            completed = subprocess.run(  # noqa: S603
                command,
                capture_output=True,
                timeout=120,
                check=True,
                creationflags=NO_CONSOLE_WINDOW if _managed_runtime() else 0,
                cwd=workdir,
                env=environment,
            )
            return Transcript(text=completed.stdout.decode("utf-8").strip())
    except (OSError, subprocess.SubprocessError, UnicodeError) as error:
        raise _transcription_failure(error, setup, desktop=desktop_runtime is not None) from error
    finally:
        _WORK.release()


@router.post("/transcribe")
async def transcribe(request: Request, services: ServicesDep) -> Transcript:
    root = _root(services)
    if not _supported():
        raise EngineUnavailableError("Install the optional offline dictation component first.")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > _MAX_BYTES:
            raise PayloadTooLargeError("Dictation accepts up to 60 seconds at a time.")
        data.extend(chunk)
    desktop_runtime = Path(sys.executable).parent if services.settings.agent_kind == "desktop" else None
    return await run_in_threadpool(_transcribe, root, bytes(data), desktop_runtime)
