# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Health, diagnostics, storage usage and cache management endpoints.

Scope: Reports app/runtime versions, OS, CPU/RAM, GPU detection (NVIDIA via nvidia-smi, Apple
Silicon via platform), ONNX Runtime providers, per-category disk usage, network exposure and the
privacy posture. Offers cache clearing. Never reports document contents or filenames.
Does NOT belong: Engine install logic (``engines``).
"""

from __future__ import annotations

import platform
import shutil
from pathlib import Path

import psutil
from fastapi import APIRouter, Depends, Request, Response

from ltts import __version__
from ltts.common import ApiModel
from ltts.container import Services, ServicesDep
from ltts.error_log import CLIENT_REFERENCE_ROUTE, ClientErrorReference, store_reference
from ltts.hardware import GpuInfo, detect_cpu, gpu_snapshot
from ltts.onnx import onnxruntime
from ltts.storage_files import files_under
from ltts.storage_router import local_peer, require_host
from ltts.synthesis.cache import CleanupResult

router = APIRouter(prefix="/api", tags=["system"])


class Health(ApiModel):
    status: str
    version: str


class StorageInfo(ApiModel):
    data_dir: str  # its path, which phones and tablets in LAN mode aren't told
    free_bytes: int
    total_bytes: int
    models_bytes: int
    audio_cache_bytes: int
    audio_cache_limit_bytes: int
    voices_bytes: int
    exports_bytes: int
    database_bytes: int


class SystemInfo(ApiModel):
    version: str
    python: str
    platform: str
    machine: str
    cpu_model: str | None = None
    cpu_cores: int
    memory_total_bytes: int
    memory_available_bytes: int
    gpus: list[GpuInfo]
    onnx_providers: list[str]
    network_exposed: bool  # started in network mode (--allow-network)
    lan_mode: bool  # LAN mode is on: paired phones and tablets can reach the app
    storage: StorageInfo
    telemetry: bool = False
    limits: dict[str, int | float]


def _folder_bytes(path: Path) -> int:
    return sum(info.st_size for _, info in files_under(path, set(), []))


def app_version(services: Services) -> str:
    """The version to report: the desktop app's build version when it set one."""
    return services.settings.build_version or __version__


@router.get("/health")
def health(services: ServicesDep) -> Health:
    return Health(status="ok", version=app_version(services))


@router.post(CLIENT_REFERENCE_ROUTE, status_code=204)
async def record_error_reference(request: Request, services: ServicesDep, report: ClientErrorReference) -> Response:
    """Write only the allowlisted reference from the app's error UI."""
    stored = await store_reference(request, services.settings, report.id, report.source, report.code)
    return Response(status_code=204 if stored else 503)


@router.get("/system")
def system_info(request: Request, services: ServicesDep) -> SystemInfo:
    settings = services.settings
    data = settings.resolved_data_dir
    disk = shutil.disk_usage(data)
    memory = psutil.virtual_memory()
    cache = services.audio_cache.stats()
    db_files = [settings.database_path, Path(f"{settings.database_path}-wal")]
    return SystemInfo(
        version=app_version(services),
        python=platform.python_version(),
        platform=f"{platform.system()} {platform.release()}",
        machine=platform.machine(),
        cpu_model=detect_cpu(),
        cpu_cores=psutil.cpu_count(logical=True) or 1,
        memory_total_bytes=memory.total,
        memory_available_bytes=memory.available,
        gpus=list(gpu_snapshot()),
        onnx_providers=list(onnxruntime().get_available_providers()),
        network_exposed=not settings.is_loopback_only,
        lan_mode=services.lan.enabled,
        storage=StorageInfo(
            data_dir="hidden on other devices"
            if services.lan.serving(request.scope) or not local_peer(request, services)
            else str(data),
            free_bytes=disk.free,
            total_bytes=disk.total,
            models_bytes=_folder_bytes(settings.resolved_models_dir),
            audio_cache_bytes=cache["bytes"],
            audio_cache_limit_bytes=cache["limitBytes"],
            voices_bytes=_folder_bytes(data / "voices"),
            exports_bytes=_folder_bytes(data / "exports"),
            database_bytes=sum(p.stat().st_size for p in db_files if p.exists()),
        ),
        limits={
            "maxUploadMb": settings.max_upload_mb,
            "maxTextChars": settings.max_text_chars,
            "maxPdfPages": settings.max_pdf_pages,
            "maxDocuments": settings.max_documents,
            "extractionTimeoutS": settings.extraction_timeout_s,
        },
    )


@router.post("/system/cache/clear", dependencies=[Depends(require_host)])
def clear_cache(services: ServicesDep) -> CleanupResult:
    result = services.audio_cache.cleanup()
    services.storage.invalidate()
    return result
