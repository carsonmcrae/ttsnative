# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Best-effort, read-only hardware detection used for diagnostics and install advice.

Scope: CPU model, current Windows display adapters, Linux DRM devices, Apple Silicon and
NVIDIA GPU memory. Install advice uses a cached inventory. Diagnostics take a fresh snapshot.
Does NOT belong: Choosing devices at inference time (engines/workers decide that themselves).
"""

from __future__ import annotations

import functools
import platform
import shutil
import subprocess
import sys
from collections.abc import Iterator
from pathlib import Path

from ltts.common import NO_CONSOLE_WINDOW, ApiModel


class GpuInfo(ApiModel):
    vendor: str
    name: str
    memory_mb: int | None
    available_memory_mb: int | None = None


_PCI_VENDORS = {"10DE": "NVIDIA", "1002": "AMD", "8086": "Intel", "5143": "Qualcomm"}
_WINDOWS_VIDEO_KEY = r"HARDWARE\DEVICEMAP\VIDEO"
_WINDOWS_CPU_KEY = r"HARDWARE\DESCRIPTION\System\CentralProcessor\0"
_MACHINE_PREFIX = "\\registry\\machine\\"


def _linux_value(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8", errors="replace").strip()
    except OSError:
        return ""


def _vendor(hardware_id: str) -> str:
    return _PCI_VENDORS.get(hardware_id.removeprefix("0x").upper(), "Other")


def _display_adapter(name: object, device_id: object) -> GpuInfo | None:
    vendor = str(device_id).casefold().partition("ven_")[2][:4]
    if not vendor or not isinstance(name, str) or not name.strip():
        return None  # skip software-only display entries
    return GpuInfo(vendor=_vendor(vendor), name=name.strip(), memory_mb=None)


def _display_paths(values: list[object]) -> Iterator[str]:
    for value in values:
        if isinstance(value, str) and value.casefold().startswith(_MACHINE_PREFIX):
            yield value[len(_MACHINE_PREFIX) :]


def _windows_adapters() -> list[GpuInfo]:
    adapters: list[GpuInfo] = []
    if sys.platform == "win32":
        import winreg

        try:
            with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, _WINDOWS_VIDEO_KEY) as key:
                paths = [winreg.EnumValue(key, i)[1] for i in range(winreg.QueryInfoKey(key)[1])]
        except OSError:
            return adapters
        seen: set[str] = set()
        for relative in _display_paths(paths):
            adapter_id = relative.rpartition("\\")[0].casefold()
            if adapter_id in seen:
                continue
            try:
                with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, relative) as key:
                    adapter = _display_adapter(
                        winreg.QueryValueEx(key, "DriverDesc")[0], winreg.QueryValueEx(key, "MatchingDeviceId")[0]
                    )
            except OSError:
                continue
            if adapter is not None:
                seen.add(adapter_id)
                adapters.append(adapter)
    return adapters


def _linux_adapters(root: Path = Path("/sys/class/drm")) -> list[GpuInfo]:
    result: list[GpuInfo] = []
    for card in sorted(root.glob("card*")):
        if not card.name.removeprefix("card").isdigit():
            continue
        device = card / "device"
        pci_vendor = _linux_value(device / "vendor")
        pci_device = _linux_value(device / "device")
        if not pci_vendor or not pci_device:
            continue
        vendor = _vendor(pci_vendor)
        name = _linux_value(device / "product_name") or f"{vendor} graphics ({pci_device})"
        vram = _linux_value(device / "mem_info_vram_total")
        result.append(GpuInfo(vendor=vendor, name=name, memory_mb=int(vram) // 1_048_576 if vram.isdecimal() else None))
    return result


def _platform_adapters() -> list[GpuInfo]:
    platform_id = sys.platform
    if platform_id == "linux":
        return _linux_adapters()
    if platform_id == "darwin" and platform.machine() == "arm64":
        return [GpuInfo(vendor="Apple", name="Apple Silicon GPU (Metal)", memory_mb=None)]
    return _windows_adapters()


@functools.cache
def detect_gpus() -> tuple[GpuInfo, ...]:
    return gpu_snapshot()


def gpu_snapshot() -> tuple[GpuInfo, ...]:
    """Prefer NVIDIA's reported memory and merge the rest of the OS display inventory."""
    nvidia = _nvidia_adapters()
    other = [gpu for gpu in _platform_adapters() if gpu.vendor != "NVIDIA" or not nvidia]
    return (*nvidia, *other)


def _nvidia_adapters() -> list[GpuInfo]:
    gpus: list[GpuInfo] = []
    smi = shutil.which("nvidia-smi")
    if smi:
        try:
            # Fixed arguments to the binary resolved above, and no shell.
            out = subprocess.run(  # noqa: S603
                [smi, "--query-gpu=name,memory.total,memory.free", "--format=csv,noheader,nounits"],
                capture_output=True,
                text=True,
                timeout=5,
                check=True,
                creationflags=NO_CONSOLE_WINDOW,
            ).stdout
            for line in out.strip().splitlines():
                name, _, amounts = line.partition(",")
                total, _, available = amounts.strip().partition(",")
                gpus.append(
                    GpuInfo(
                        vendor="NVIDIA",
                        name=name.strip(),
                        memory_mb=int(total) if total.isdecimal() else None,
                        available_memory_mb=int(available) if available.strip().isdecimal() else None,
                    )
                )
        except (OSError, subprocess.SubprocessError, ValueError):
            pass
    return gpus


@functools.cache
def detect_cpu() -> str:
    """A readable CPU model when the platform provides one, falling back to architecture."""
    model = ""
    if sys.platform == "win32":
        import winreg

        try:
            with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, _WINDOWS_CPU_KEY) as key:
                model = str(winreg.QueryValueEx(key, "ProcessorNameString")[0])
        except OSError:
            pass
    if sys.platform == "linux":
        for line in _linux_value(Path("/proc/cpuinfo")).splitlines():
            name, _, value = line.partition(":")
            if name.strip() == "model name":
                model = value
                break
    return model.strip() or platform.processor() or platform.machine()
