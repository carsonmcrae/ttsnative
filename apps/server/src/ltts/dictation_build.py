# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Prepare Whisper.cpp locally from its pinned official release.

Scope: macOS/Linux host build prerequisites, staging and CLI integrity checks.
Does NOT belong: Installing toolchains, serving downloads, or running transcription.
"""

from __future__ import annotations

import hashlib
import os
import platform
import shutil
import subprocess
import tarfile
from contextlib import suppress
from pathlib import Path, PurePosixPath

SOURCE = (
    "https://github.com/ggml-org/whisper.cpp/archive/refs/tags/v1.9.6.tar.gz",
    "7ab15dc88022d2425ad94dcffd8abbf1b6d7018089b4e48d6b40780738e0b445",
    11_000_000,
)
CLI = "whisper-cli"
MANIFEST = "whisper-build.sha256"
LICENSE = "whisper-LICENSE"
FILES = {CLI, MANIFEST, LICENSE}
_SOURCE_DIR = "whisper.cpp-1.9.6"
_MAX_SOURCE_FILES = 2_600
_MAX_SOURCE_BYTES = 45_000_000
_SIGKILL = 9  # POSIX signal, unavailable as a Python constant on Windows.


def digest(path: Path) -> str:
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def _fingerprint(root: Path) -> str:
    return "\n".join((SOURCE[1], digest(root / CLI), digest(root / LICENSE))) + "\n"


def verified_cli(root: Path) -> Path | None:
    """Check local build files without trusting links or a previous install status."""
    if any((root / name).is_symlink() or not (root / name).is_file() for name in FILES):
        return None
    cli = root / CLI
    if not os.access(cli, os.X_OK):
        return None
    try:
        with (root / MANIFEST).open("rb") as manifest:
            return cli if manifest.read(196) == _fingerprint(root).encode("ascii") else None
    except OSError:
        return None


def _apple_tools_installed() -> bool:
    try:
        selected = subprocess.run(
            ["/usr/bin/xcode-select", "-p"],
            check=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=5,
        )
        developer = Path(os.fsdecode(selected.stdout).strip())
        return developer.is_absolute() and developer.is_dir()
    except (OSError, subprocess.SubprocessError):
        return False


def toolchain() -> dict[str, str]:
    """Return tools already installed by the host owner."""
    if platform.system() == "Darwin" and not _apple_tools_installed():
        return {}
    tools = {}
    for name in ("cmake", "make", "cc", "c++"):
        path = shutil.which(name)
        if path is None:
            return {}
        tools[name] = str(Path(path).absolute())
    return tools


def _extract_source(archive: Path, target: Path) -> Path:
    # The download layer checks the digest. Check again at the extraction boundary.
    if digest(archive) != SOURCE[1]:
        raise ValueError("Whisper source did not match the pinned digest")
    with tarfile.open(archive, "r:gz") as packaged:
        size = 0
        seen: set[PurePosixPath] = set()
        members = []
        for member in packaged:
            name = PurePosixPath(member.name)
            size += member.size
            if (
                name.parts[:1] != (_SOURCE_DIR,)
                or ".." in name.parts
                or ":" in member.name
                or "\\" in member.name
                or not (member.isdir() or member.isreg())
                or name in seen
            ):
                raise ValueError("Whisper source contained an unexpected archive entry")
            if size > _MAX_SOURCE_BYTES or len(seen) >= _MAX_SOURCE_FILES:
                raise ValueError("Whisper source exceeded its extraction limit")
            seen.add(name)
            members.append(member)
        packaged.extractall(target, members, filter="data")
    return target / _SOURCE_DIR


def _run_build_step(command: list[str], *, cwd: Path, env: dict[str, str], timeout: int) -> None:
    with subprocess.Popen(  # noqa: S603 - locally resolved compiler and fixed build arguments
        command,
        cwd=cwd,
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    ) as process:
        try:
            result = process.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            # Kill the dedicated POSIX group, including make and compiler children.
            with suppress(ProcessLookupError):
                os.kill(-process.pid, _SIGKILL)
            raise
    if result:
        raise subprocess.CalledProcessError(result, command)


def build_cli(archive: Path, stage: Path, tools: dict[str, str]) -> None:
    source = _extract_source(archive, stage.parent)
    build = stage.parent / "whisper-build"
    # Avoid compiler wrappers or build flags supplied through environment variables.
    env = {"PATH": os.environ.get("PATH", os.defpath), "TMPDIR": str(stage.parent)}
    _run_build_step(
        [
            tools["cmake"],
            "-S",
            str(source),
            "-B",
            str(build),
            "-G",
            "Unix Makefiles",
            "-DCMAKE_BUILD_TYPE=Release",
            f"-DCMAKE_MAKE_PROGRAM={tools['make']}",
            f"-DCMAKE_C_COMPILER={tools['cc']}",
            f"-DCMAKE_CXX_COMPILER={tools['c++']}",
            "-DBUILD_SHARED_LIBS=OFF",
            "-DFETCHCONTENT_FULLY_DISCONNECTED=ON",
            "-DWHISPER_BUILD_TESTS=OFF",
            "-DWHISPER_BUILD_SERVER=OFF",
            "-DWHISPER_CURL=OFF",
            "-DGGML_METAL=OFF",
            "-DGGML_BLAS=OFF",
            "-DGGML_OPENMP=OFF",
            "-DGGML_CCACHE=OFF",
        ],
        timeout=120,
        env=env,
        cwd=stage.parent,
    )
    _run_build_step(
        [tools["cmake"], "--build", str(build), "--target", CLI, "--parallel", "2"],
        timeout=600,
        env=env,
        cwd=stage.parent,
    )
    cli = stage / CLI
    shutil.copyfile(build / "bin" / CLI, cli)
    cli.chmod(0o700)
    shutil.copyfile(source / "LICENSE", stage / LICENSE)
    subprocess.run(  # noqa: S603 - freshly built CLI from verified upstream source
        [str(cli), "--help"],
        check=True,
        capture_output=True,
        timeout=15,
        env=env,
        cwd=stage,
    )
    (stage / MANIFEST).write_text(_fingerprint(stage), encoding="ascii", newline="\n")
