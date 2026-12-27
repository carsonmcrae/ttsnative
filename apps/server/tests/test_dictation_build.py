# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Exercise the managed POSIX Whisper.cpp build without invoking host tooling.

Scope: Source verification, bounded extraction, compiler selection and installed integrity.
Does NOT belong: Audio capture, transcription quality, or actual platform certification.
"""

from __future__ import annotations

import io
import subprocess
import tarfile
from contextlib import nullcontext
from pathlib import Path
from types import SimpleNamespace

import pytest

from ltts import dictation_build

_SOURCE_DIR = dictation_build._SOURCE_DIR


def archive(tmp_path: Path, entries: list[tuple[str, bytes | None]]) -> Path:
    path = tmp_path / "source.tar.gz"
    with tarfile.open(path, "w:gz") as source:
        for name, content in entries:
            member = tarfile.TarInfo(name)
            if content is None:
                member.type = tarfile.DIRTYPE
                source.addfile(member)
            else:
                member.size = len(content)
                source.addfile(member, io.BytesIO(content))
    return path


def pin(path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        dictation_build, "SOURCE", ("https://example.invalid/source", dictation_build.digest(path), 1000)
    )


@pytest.mark.parametrize(
    "name",
    [
        f"{_SOURCE_DIR}/C:relative",
        "../outside",
        f"{_SOURCE_DIR}/../outside",
        f"{_SOURCE_DIR}/escape\\file",
        f"{_SOURCE_DIR}/input",
    ],
)
def test_rejects_unexpected_paths_and_duplicates(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    name: str,
) -> None:
    path = archive(tmp_path, [(f"{_SOURCE_DIR}/input", b"a"), (name, b"b")])
    pin(path, monkeypatch)
    with pytest.raises(ValueError, match="unexpected archive entry"):
        dictation_build._extract_source(path, tmp_path)
    assert not (tmp_path / _SOURCE_DIR).exists()


def test_rejects_links_even_inside_the_source_prefix(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    path = tmp_path / "source.tar.gz"
    with tarfile.open(path, "w:gz") as source:
        member = tarfile.TarInfo(f"{_SOURCE_DIR}/link")
        member.type = tarfile.SYMTYPE
        member.linkname = "CMakeLists.txt"
        source.addfile(member)
    pin(path, monkeypatch)
    with pytest.raises(ValueError, match="unexpected archive entry"):
        dictation_build._extract_source(path, tmp_path)


def test_rejects_unpinned_and_oversized_sources(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    path = archive(tmp_path, [(_SOURCE_DIR, None), (f"{_SOURCE_DIR}/file", b"data")])
    with pytest.raises(ValueError, match="pinned digest"):
        dictation_build._extract_source(path, tmp_path)
    pin(path, monkeypatch)
    with monkeypatch.context() as smaller:
        smaller.setattr(dictation_build, "_MAX_SOURCE_BYTES", 2)
        with pytest.raises(ValueError, match="extraction limit"):
            dictation_build._extract_source(path, tmp_path)
    monkeypatch.setattr(dictation_build, "_MAX_SOURCE_FILES", 1)
    with pytest.raises(ValueError, match="extraction limit"):
        dictation_build._extract_source(path, tmp_path)


@pytest.mark.parametrize("system", ["Darwin", "Linux"])
def test_uses_an_existing_toolchain_only(monkeypatch: pytest.MonkeyPatch, tmp_path: Path, system: str) -> None:
    monkeypatch.setattr(dictation_build.platform, "system", lambda: system)
    versions = {name: str(tmp_path / name) for name in ("cmake", "make", "cc", "c++")}
    monkeypatch.setattr(dictation_build.shutil, "which", versions.get)

    def run(command: list[str], **_: object) -> subprocess.CompletedProcess[bytes]:
        assert command == ["/usr/bin/xcode-select", "-p"]
        return subprocess.CompletedProcess(command, 0, stdout=str(tmp_path).encode() + b"\n")

    monkeypatch.setattr(dictation_build.subprocess, "run", run)
    assert dictation_build.toolchain() == versions
    versions.pop("c++")
    assert dictation_build.toolchain() == {}
    if system == "Darwin":
        for path in (Path("relative"), tmp_path / "not-installed"):
            selected = subprocess.CompletedProcess("xcode-select", 0, stdout=str(path).encode())
            monkeypatch.setattr(dictation_build.subprocess, "run", lambda *_, value=selected, **__: value)
            assert not dictation_build._apple_tools_installed()

        def missing(*_: object, **__: object) -> None:
            raise subprocess.CalledProcessError(2, "xcode-select")

        monkeypatch.setattr(dictation_build.subprocess, "run", missing)
        assert not dictation_build._apple_tools_installed()
        assert dictation_build.toolchain() == {}


def test_build_stages_cli_license_and_digest_before_use(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    path = archive(tmp_path, [(_SOURCE_DIR, None), (f"{_SOURCE_DIR}/LICENSE", b"MIT")])
    pin(path, monkeypatch)
    stage = tmp_path / "verified"
    stage.mkdir()
    tools = {name: str(tmp_path / name) for name in ("cmake", "make", "cc", "c++")}
    commands = []

    def build_step(command: list[str], **options: object) -> None:
        assert options["timeout"] in {120, 600}
        commands.append(command)
        if "--build" in command:
            output = Path(command[2]) / "bin"
            output.mkdir(parents=True)
            (output / dictation_build.CLI).write_bytes(b"CLI")

    def run(command: list[str], **options: object) -> subprocess.CompletedProcess[bytes]:
        assert options["capture_output"] is True
        commands.append(command)
        return subprocess.CompletedProcess(command, 0)

    monkeypatch.setattr(dictation_build, "_run_build_step", build_step)
    monkeypatch.setattr(dictation_build.subprocess, "run", run)
    assert dictation_build.verified_cli(stage) is None
    dictation_build.build_cli(path, stage, tools)
    cli = stage / dictation_build.CLI
    assert commands[0][0] == tools["cmake"]
    assert "-DBUILD_SHARED_LIBS=OFF" in commands[0] and "-DWHISPER_CURL=OFF" in commands[0]
    assert commands[1][-4:] == ["--target", "whisper-cli", "--parallel", "2"]
    assert commands[2] == [str(cli), "--help"]
    assert (stage / dictation_build.LICENSE).read_bytes() == b"MIT"
    assert dictation_build.verified_cli(stage) == cli

    with monkeypatch.context() as permissions:
        permissions.setattr(dictation_build.os, "access", lambda *_: False)
        assert dictation_build.verified_cli(stage) is None

    with monkeypatch.context() as unreadable:

        def denied(_: Path) -> str:
            raise PermissionError

        unreadable.setattr(dictation_build, "digest", denied)
        assert dictation_build.verified_cli(stage) is None

    cli.write_bytes(b"replaced CLI")
    assert dictation_build.verified_cli(stage) is None


@pytest.mark.parametrize("outcome", ["ready", "failed", "timed-out", "already-exited"])
def test_build_step_bounds_the_entire_process_group(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    outcome: str,
) -> None:
    signals = []
    command = ["cmake", "--build"]

    def wait(*, timeout: int) -> int:
        assert timeout == 5
        if outcome in {"timed-out", "already-exited"}:
            raise subprocess.TimeoutExpired(command, timeout)
        return 1 if outcome == "failed" else 0

    def popen(received: list[str], **options: object) -> nullcontext[SimpleNamespace]:
        assert received == command and options["start_new_session"] is True
        return nullcontext(SimpleNamespace(pid=321, wait=wait))

    def kill(pid: int, signal: int) -> None:
        signals.append((pid, signal))
        if outcome == "already-exited":
            raise ProcessLookupError

    monkeypatch.setattr(dictation_build.subprocess, "Popen", popen)
    monkeypatch.setattr(dictation_build.os, "kill", kill)
    if outcome == "ready":
        dictation_build._run_build_step(command, cwd=tmp_path, env={}, timeout=5)
    elif outcome == "failed":
        with pytest.raises(subprocess.CalledProcessError):
            dictation_build._run_build_step(command, cwd=tmp_path, env={}, timeout=5)
    else:
        with pytest.raises(subprocess.TimeoutExpired):
            dictation_build._run_build_step(command, cwd=tmp_path, env={}, timeout=5)
        assert signals == [(-321, dictation_build._SIGKILL)]
