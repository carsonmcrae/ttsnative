# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Let the host manage portable manuscript protection and recovery.

Scope: Settings, status, manual backup and bounded ZIP inspection and restore routes.
Does NOT belong: Authorizing paired clients or implementing the archive format.
"""

from __future__ import annotations

from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from fastapi import Path as RoutePath
from fastapi.concurrency import run_in_threadpool

from ltts.common import MB, ApiModel, save_request_body
from ltts.container import ServicesDep
from ltts.errors import ConflictError
from ltts.manuscript_backup import ManualBackup, ProtectionSettings, ProtectionStatus, SnapshotInfo, snapshot_info
from ltts.manuscript_backup_archive import MAX_ARCHIVE_BYTES, SnapshotManifest
from ltts.manuscript_models import Manuscript
from ltts.storage_router import require_host

router = APIRouter(
    prefix="/api/recovery/manuscripts", tags=["manuscript protection"], dependencies=[Depends(require_host)]
)
SnapshotId = Annotated[str, RoutePath(pattern=r"^[0-9a-f]{32}-[0-9a-f]{32}$")]


class DirectoryChoice(ApiModel):
    directory: str | None


@router.get("")
def protection_status(services: ServicesDep) -> ProtectionStatus:
    return services.manuscript_protection.status()


@router.put("")
def protection_settings(body: ProtectionSettings, services: ServicesDep) -> ProtectionStatus:
    return services.manuscript_protection.configure(body)


@router.post("/open", status_code=204)
def show_backup_directory(services: ServicesDep) -> Response:
    services.manuscript_protection.open_directory()
    return Response(status_code=204)


@router.post("/choose-directory")
def choose_backup_directory(services: ServicesDep) -> DirectoryChoice:
    return DirectoryChoice(directory=services.manuscript_protection.choose_directory())


@router.post("/backup")
def back_up_manuscripts(body: ManualBackup, services: ServicesDep) -> ProtectionStatus:
    protection = services.manuscript_protection
    protection.sync(body.manuscript_id, manual=True)
    return protection.status()


@router.get("/snapshots")
def backup_snapshots(services: ServicesDep) -> list[SnapshotInfo]:
    return services.manuscript_protection.snapshots()


@router.get("/snapshots/{snapshot_id}/preview")
def preview_backup(snapshot_id: SnapshotId, services: ServicesDep) -> Manuscript:
    return services.manuscript_protection.read(snapshot_id)


@router.post("/snapshots/{snapshot_id}/restore", status_code=201)
def restore_backup(snapshot_id: SnapshotId, services: ServicesDep) -> Manuscript:
    protection = services.manuscript_protection
    return protection.recover(protection.read(snapshot_id))


async def _uploaded(request: Request, services: ServicesDep) -> tuple[SnapshotManifest, Manuscript]:
    settings = services.settings
    with TemporaryDirectory(dir=settings.path("tmp"), prefix=".manuscript-recovery-") as staged:
        path = Path(staged) / "manuscript.zip"
        received, _ = await save_request_body(
            request,
            path,
            min(MAX_ARCHIVE_BYTES, 4 * settings.max_text_chars + 2 * MB),
            reserve_mb=settings.min_free_disk_mb,
        )
        declared = request.headers.get("content-length")
        if declared and (declared.lstrip("0") or "0") != str(received):
            raise ConflictError("The backup file did not arrive completely.", code="manuscript_backup_partial")
        return await run_in_threadpool(services.manuscript_protection.read_upload, path)


@router.post("/inspect-upload")
async def inspect_uploaded_backup(request: Request, services: ServicesDep) -> SnapshotInfo:
    manifest, _ = await _uploaded(request, services)
    return snapshot_info(manifest)


@router.post("/restore-upload", status_code=201)
async def restore_uploaded_backup(request: Request, services: ServicesDep) -> Manuscript:
    _, item = await _uploaded(request, services)
    return await run_in_threadpool(services.manuscript_protection.recover, item)
