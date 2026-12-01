# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Let the local desktop or browser create, verify, download and restore portable files.

Scope: Archive IDs, local-owner access and separate recovered libraries. All archives are private
to the active account until the owner explicitly downloads one.
Does NOT belong: Secret export or switching the running library.
"""

from __future__ import annotations

import re
from datetime import datetime
from pathlib import Path
from threading import Lock
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends
from fastapi import Path as RoutePath
from fastapi.responses import FileResponse
from pydantic import ConfigDict

from ltts.common import ApiModel
from ltts.container import ServicesDep
from ltts.errors import ConflictError, NotFoundError
from ltts.recovery_portable import (
    PortableManifest,
    Scope,
    archive_manifest,
    create_archive,
    restore_archive,
    verify_archive,
)
from ltts.recovery_router import RecoveredCopy, _inside, _local

_ID = r"^[0-9a-f]{32}$"
ArchiveId = Annotated[str, RoutePath(pattern=_ID)]
_ARCHIVING = Lock()
router = APIRouter(prefix="/api/recovery/archives", tags=["portable backup"], dependencies=[Depends(_local)])


class PortableRequest(ApiModel):
    model_config = ConfigDict(extra="forbid")
    scope: Scope


class ArchiveInfo(ApiModel):
    id: str
    size: int
    scope: Scope | None
    schema_version: int | None
    created_at: datetime | None
    contents: dict[str, int]
    compatible: bool


def _root(services: ServicesDep) -> Path:
    recovery = _inside(services.db.path.parent, "recovery")
    return _inside(recovery, "portable")


def _item(services: ServicesDep, archive_id: str) -> Path:
    path = _inside(_root(services), f"{archive_id}.zip")
    if not path.is_file():
        raise NotFoundError("That portable backup is unavailable.", code="backup_missing")
    return path


def _info(path: Path, manifest: PortableManifest | None) -> ArchiveInfo:
    contents: dict[str, int] = {}
    if manifest:
        for member in manifest.files:
            category = member.path.split("/", 1)[0]
            contents[category] = contents.get(category, 0) + member.bytes
    return ArchiveInfo(
        id=path.stem,
        size=path.stat().st_size,
        scope=manifest.scope if manifest else None,
        schema_version=manifest.schema_version if manifest else None,
        created_at=manifest.created_at if manifest else None,
        contents=contents,
        compatible=manifest is not None,
    )


@router.get("")
def list_archives(services: ServicesDep) -> list[ArchiveInfo]:
    root = _root(services)
    if not root.exists():
        return []
    records = []
    for entry in root.iterdir():
        if not re.fullmatch(_ID, entry.stem) or entry.suffix != ".zip":
            continue
        path = _inside(root, entry.name)
        if not path.is_file():
            continue
        try:
            manifest = archive_manifest(path)
        except ConflictError:
            manifest = None
        records.append(_info(path, manifest))
    return sorted(records, key=lambda item: item.created_at.isoformat() if item.created_at else "", reverse=True)


@router.post("", status_code=201)
def make_archive(body: PortableRequest, services: ServicesDep) -> ArchiveInfo:
    if not _ARCHIVING.acquire(blocking=False):
        raise ConflictError("A library backup is already being created.", code="backup_busy")
    try:
        root = _root(services)
        root.mkdir(parents=True, exist_ok=True, mode=0o700)
        path = _inside(root, f"{uuid4().hex}.zip")
        manifest = create_archive(services.db.path.parent, path, body.scope, services.settings.min_free_disk_mb)
        return _info(path, manifest)
    finally:
        _ARCHIVING.release()


@router.get("/{archive_id}/download", response_class=FileResponse)
def download_archive(archive_id: ArchiveId, services: ServicesDep) -> FileResponse:
    path = _item(services, archive_id)
    return FileResponse(
        path,
        filename=f"TTSNative-backup-{archive_id[:8]}.zip",
        media_type="application/zip",
    )


@router.post("/{archive_id}/verify")
def verify_portable(archive_id: ArchiveId, services: ServicesDep) -> ArchiveInfo:
    path = _item(services, archive_id)
    return _info(path, verify_archive(path))


@router.post("/{archive_id}/restore-copy", status_code=201)
def restore_portable(archive_id: ArchiveId, services: ServicesDep) -> RecoveredCopy:
    path = _item(services, archive_id)
    restored = restore_archive(path, path.parent.parent, services.settings.min_free_disk_mb)
    return RecoveredCopy(directory=str(restored))
