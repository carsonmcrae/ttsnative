# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Install the isolated Kokoro CUDA runtime.
Scope: Pinned wheels and transactional local directory installation and removal.
Does NOT belong: Selecting a device for a narration request.

Download, verify and install the optional CUDA runtime without changing the bundled runtime."""

from __future__ import annotations

import logging
import platform
import re
import shutil
import stat
import sys
from collections.abc import Callable
from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory
from typing import Any, Literal
from zipfile import BadZipFile, ZipFile, ZipInfo

from ltts.common import MB, ensure_free_space, new_id
from ltts.engines.base import AcceleratorInfo
from ltts.engines.device_policy import install_blocker
from ltts.engines.kokoro_cuda_pins import CUDA_WHEELS, DISK_BYTES, PACK_VERSION
from ltts.errors import EngineUnavailableError
from ltts.hardware import GpuInfo, detect_gpus
from ltts.jobs import JobContext
from ltts.modelstore.store import ModelStore

log = logging.getLogger("ltts.engines.kokoro.cuda")
_RUNTIME_NAME = re.compile(r"runtime-[0-9a-f]{32}\Z")
_WORKING_BYTES = CUDA_WHEELS.total_bytes + DISK_BYTES

# Minimum architecture for the pinned CUDA 13 libraries and CUDA 13 minimum driver family.
# https://docs.nvidia.com/deploy/cuda-compatibility/latest/minor-version-compatibility.html
# https://docs.nvidia.com/deeplearning/cudnn/backend/v9.28.1/reference/support-matrix.html
_MIN_COMPUTE_CAPABILITY = (7, 5)
_MIN_DRIVER_MAJOR = 580
_GPU_TOO_OLD = "This runtime needs an NVIDIA GPU with CUDA compute capability 7.5 (Turing) or newer."
_DRIVER_TOO_OLD = "Update the NVIDIA graphics driver to version 580 or newer to install this runtime."


def _nvidia_blocker(gpu: GpuInfo) -> str | None:
    compute = gpu.cuda_compute_capability
    if compute is not None and compute < _MIN_COMPUTE_CAPABILITY:
        return _GPU_TOO_OLD
    driver = gpu.nvidia_driver_major
    if driver is not None and driver < _MIN_DRIVER_MAJOR:
        return _DRIVER_TOO_OLD
    return None


def _blocker() -> str | None:
    platform_id = sys.platform
    if platform_id != "win32" or platform.machine().lower() not in ("amd64", "x86_64"):
        return "This optional CUDA pack currently supports Windows x64."
    if sys.version_info[:2] != (3, 12):
        return "This optional CUDA pack requires the app’s Python 3.12 runtime."
    if install_blocker():
        return "Windows S mode blocks optional runtimes downloaded outside the Microsoft Store."
    blockers = {_nvidia_blocker(gpu) for gpu in detect_gpus() if gpu.vendor == "NVIDIA"}
    if not blockers:
        return "A compatible NVIDIA GPU and CUDA 13 driver are required."
    # A compatible or unknown device can still be checked by the installed worker's speech probe.
    if None in blockers:
        return None
    return (
        next(iter(blockers))
        if len(blockers) == 1
        else "This runtime needs an NVIDIA GPU with CUDA compute capability 7.5 (Turing) or newer "
        "and an NVIDIA driver version 580 or newer."
    )


class KokoroCudaPack:
    def __init__(self, root: Path, reserve_mb: int):
        self.root = root
        self._reserve_mb = reserve_mb
        self._marker = root / "active-runtime"

    def _installed(self) -> tuple[str, Path] | None:
        try:
            version, name = self._marker.read_text(encoding="ascii").splitlines()
        except (OSError, ValueError):
            return None
        if not _RUNTIME_NAME.fullmatch(name):
            return None
        return version, self.root / name

    def runtime(self) -> Path | None:
        installed = self._installed()
        if installed is None or installed[0] != PACK_VERSION:
            return None
        path = installed[1]
        if not path.is_symlink() and not path.is_junction() and (path / "onnxruntime").is_dir():
            return path
        return None

    def info(self) -> AcceleratorInfo:
        blocker = _blocker()
        status: Literal["available", "installed", "needs_repair"] = "available"
        if self.runtime():
            status = "installed"
        elif self._marker.is_file():
            status = "needs_repair"
        return AcceleratorInfo(
            status="blocked" if blocker and status == "available" else status,
            download_bytes=CUDA_WHEELS.total_bytes,
            disk_bytes=DISK_BYTES,
            staging_bytes=_WORKING_BYTES,
            blocked_reason=blocker,
        )

    def install(
        self, context: JobContext, qualify: Callable[[Path], None], activate: Callable[[Path], None]
    ) -> dict[str, Any]:
        if blocker := _blocker():
            raise EngineUnavailableError(blocker, code="accelerator_unavailable")
        self.root.mkdir(parents=True, exist_ok=True)
        ensure_free_space(self.root, _WORKING_BYTES, self._reserve_mb)
        with TemporaryDirectory(prefix="install-", dir=self.root) as temporary:
            stage = Path(temporary)
            wheel_store = ModelStore(stage / "downloads", reserve_mb=self._reserve_mb)
            wheel_store.artifacts = {PACK_VERSION: CUDA_WHEELS}
            wheel_store.allowed_hosts = frozenset({"files.pythonhosted.org"})

            def progress(done: int, total: int, _name: str) -> None:
                context.update(0.80 * done / total, f"Downloading NVIDIA runtime ({done // MB} / {total // MB} MB)…")

            wheel_store.install(PACK_VERSION, progress, lambda: context.canceled)
            wheel_store.require_intact(PACK_VERSION)
            runtime = stage / "runtime"
            context.update(0.83, "Unpacking the verified NVIDIA runtime…", force=True)
            _unpack(runtime, wheel_store.directory(PACK_VERSION), context)
            context.update(0.95, "Testing real Kokoro CUDA speech…", force=True)
            qualify(runtime)
            context.check()
            activate(runtime)
        return {"backend": "cuda", "downloadBytes": CUDA_WHEELS.total_bytes}

    def publish(self, runtime: Path) -> None:
        destination = self.root / f"runtime-{new_id()}"
        previous = self._installed()
        pending = destination.with_suffix(".pending")
        try:
            pending.write_text(f"{PACK_VERSION}\n{destination.name}\n", encoding="ascii")
            runtime.rename(destination)
            pending.replace(self._marker)
        finally:
            pending.unlink(missing_ok=True)
            # A failed publication must leave the earlier marker and runtime usable.
            if self._installed() != (PACK_VERSION, destination):
                _remove_runtime(destination)
        if previous:
            _remove_runtime(previous[1])

    def uninstall(self) -> None:
        previous = self._installed()
        self._marker.unlink(missing_ok=True)
        if previous:
            _remove_runtime(previous[1])


def _remove_runtime(path: Path | None) -> None:
    if path is not None and path.is_dir() and not path.is_junction() and not path.is_symlink():
        try:
            shutil.rmtree(path)
        except OSError as exc:
            log.warning("could not remove an inactive CUDA runtime", extra={"error_type": type(exc).__name__})


def _member_path(entry: ZipInfo) -> PurePosixPath:
    member = PurePosixPath(entry.filename)
    file_type = stat.S_IFMT(entry.external_attr >> 16)
    original = entry.orig_filename
    if member.is_absolute() or "\\" in original or ":" in original or "\x00" in original or ".." in member.parts:
        raise BadZipFile("Unsafe wheel entry")
    if file_type not in (0, stat.S_IFREG, stat.S_IFDIR) or any(part.endswith((" ", ".")) for part in member.parts):
        raise BadZipFile("Unsafe wheel file type")
    return member


def _unpack(destination: Path, wheels: Path, context: JobContext) -> None:
    total = 0
    for file in CUDA_WHEELS.files:
        with ZipFile(wheels / file.name) as archive:
            for entry in archive.infolist():
                context.check()
                path = destination / _member_path(entry)
                if entry.is_dir():
                    continue
                total += entry.file_size
                if total > DISK_BYTES:
                    raise BadZipFile("CUDA wheel pack exceeds its pinned size")
                path.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(entry) as source, path.open("xb") as output:
                    while block := source.read(MB):
                        context.check()
                        output.write(block)
    if total != DISK_BYTES:
        raise BadZipFile("CUDA wheel pack has the wrong unpacked size")
