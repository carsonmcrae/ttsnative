# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Let the local desktop or browser create, verify, download and restore portable files.

Scope: Archive IDs, local-owner access and separate recovered libraries. All archives are private
to the active account until the owner explicitly downloads one.
Does NOT belong: Secret export or switching the running library.
"""

from __future__ import annotations

import os
import re
from collections.abc import Iterator
from contextlib import contextmanager, suppress
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, Request, Response
from fastapi import Path as RoutePath
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from pydantic import ConfigDict
from starlette.types import Receive, Send
from starlette.types import Scope as AsgiScope

from ltts.common import ApiModel, save_request_body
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
from ltts.recovery_update_backups import (
    AUTOMATIC_BACKUPS_TO_KEEP,
    forget_update_backup,
    record_update_backup,
    tracked_update_backups,
    update_backup_record,
)
from ltts.storage_router import require_host
from ltts.system import app_version

_ID = r"^[0-9a-f]{32}$"
ArchiveId = Annotated[str, RoutePath(pattern=_ID)]
_ARCHIVING = Lock()
_USE_LOCK = Lock()
_USERS: dict[Path, int] = {}
_REMOVING = -1
router = APIRouter(prefix="/api/recovery/archives", tags=["portable backup"], dependencies=[Depends(_local)])


class PortableRequest(ApiModel):
    model_config = ConfigDict(extra="forbid")
    scope: Scope
    origin: Literal["pre-update"] | None = None


class ArchiveInfo(ApiModel):
    id: str
    size: int
    scope: Scope | None
    schema_version: int | None
    created_at: datetime | None
    contents: dict[str, int]
    compatible: bool
    origin: Literal["pre-update"] | None = None
    source_version: str | None = None


def _root(services: ServicesDep) -> Path:
    recovery = _inside(services.db.path.parent, "recovery")
    return _inside(recovery, "portable")


def _archives(root: Path) -> Iterator[Path]:
    for entry in root.glob("*.zip"):
        if entry.suffix == ".zip" and re.fullmatch(_ID, entry.stem):
            yield entry


def _item(services: ServicesDep, archive_id: str) -> Path:
    root = _root(services)
    # An external ID selects a known entry. It never becomes part of a path.
    selected = next((_inside(root, entry.name) for entry in _archives(root) if entry.stem == archive_id), None)
    if selected is None or not selected.is_file():
        raise _missing_archive()
    return selected


def _missing_archive() -> NotFoundError:
    return NotFoundError("That portable backup is unavailable.", code="backup_missing")


def _archive_stat(path: Path) -> os.stat_result:
    try:
        return path.stat()
    except FileNotFoundError as exc:
        raise _missing_archive() from exc


@contextmanager
def _archive_use(path: Path, *, remove: bool = False) -> Iterator[None]:
    """Allow concurrent readers and exclude deletion without a lock around disk I/O."""
    with _USE_LOCK:
        users = _USERS.get(path, 0)
        if users == _REMOVING or (remove and users):
            raise ConflictError("That backup is in use. Try again when it finishes.", code="backup_in_use")
        _USERS[path] = _REMOVING if remove else users + 1
    try:
        yield
    finally:
        with _USE_LOCK:
            if _USERS[path] > 1:
                _USERS[path] -= 1
            else:
                del _USERS[path]


class ArchiveResponse(FileResponse):
    """Keep the ZIP reserved through the actual ASGI transfer, including ranges."""

    async def __call__(self, scope: AsgiScope, receive: Receive, send: Send) -> None:
        path = Path(self.path)
        with _archive_use(path):
            self.stat_result = await run_in_threadpool(_archive_stat, path)
            self.set_stat_headers(self.stat_result)
            # Keep streaming inside this scope even on servers offering a path handoff.
            await super().__call__({**scope, "extensions": {}}, receive, send)


def _info(path: Path, manifest: PortableManifest | None, entry: os.stat_result) -> ArchiveInfo:
    contents: dict[str, int] = {}
    if manifest:
        for member in manifest.files:
            category = member.path.split("/", 1)[0]
            contents[category] = contents.get(category, 0) + member.bytes
    update = update_backup_record(path, entry) if manifest else None
    return ArchiveInfo(
        id=path.stem,
        size=entry.st_size,
        scope=manifest.scope if manifest else None,
        schema_version=manifest.schema_version if manifest else None,
        created_at=manifest.created_at if manifest else None,
        contents=contents,
        compatible=manifest is not None,
        origin="pre-update" if update else None,
        source_version=update.source_version if update else None,
    )


@router.get("")
def list_archives(services: ServicesDep) -> list[ArchiveInfo]:
    root = _root(services)
    records = []
    for entry in _archives(root):
        path = _inside(root, entry.name)
        if not path.is_file():
            continue
        try:
            manifest = archive_manifest(path)
        except ConflictError:
            manifest = None
        try:
            records.append(_info(path, manifest, _archive_stat(path)))
        except NotFoundError:
            continue
    return sorted(records, key=lambda item: item.created_at.isoformat() if item.created_at else "", reverse=True)


def _rotate_update_backups(newest: Path) -> None:
    older = sorted(
        ((path, record) for path, record in tracked_update_backups(newest.parent) if path != newest),
        key=lambda backup: (backup[1].created_at, backup[0].stem),
        reverse=True,
    )
    # The verified replacement is reserved by the creator. Try locked copies again next time.
    for path, record in older[AUTOMATIC_BACKUPS_TO_KEEP - 1 :]:
        with suppress(ConflictError, NotFoundError, OSError), _archive_use(path, remove=True):
            if record == update_backup_record(path, _archive_stat(path)):
                path.unlink()
                forget_update_backup(path)


@router.post("", status_code=201)
def make_archive(body: PortableRequest, request: Request, services: ServicesDep) -> ArchiveInfo:
    if body.origin == "pre-update":
        require_host(request, services)
        if body.scope != "complete":
            raise ConflictError(
                "An automatic update backup must include the complete library.", code="backup_incomplete"
            )
    if not _ARCHIVING.acquire(blocking=False):
        raise ConflictError("A library backup is already being created.", code="backup_busy")
    try:
        root = _root(services)
        root.mkdir(parents=True, exist_ok=True, mode=0o700)
        path = _inside(root, f"{uuid4().hex}.zip")
        with _archive_use(path):
            manifest = create_archive(services.db.path.parent, path, body.scope, services.settings.min_free_disk_mb)
            entry = _archive_stat(path)
            if body.origin == "pre-update":
                try:
                    record_update_backup(path, entry, app_version(services), manifest.created_at)
                except (ConflictError, OSError) as exc:
                    services.storage.invalidate()
                    raise ConflictError(
                        "The backup was saved, but could not be marked as an update backup. Try again.",
                        code="backup_tracking_failed",
                    ) from exc
                _rotate_update_backups(path)
            info = _info(path, manifest, entry)
        services.storage.invalidate()
        return info
    finally:
        _ARCHIVING.release()


@router.get("/{archive_id}/download", response_class=FileResponse)
def download_archive(archive_id: ArchiveId, services: ServicesDep) -> FileResponse:
    path = _item(services, archive_id)
    return ArchiveResponse(
        path,
        filename=f"TTSNative-backup-{path.stem[:8]}.zip",
        media_type="application/zip",
    )


@router.delete("/{archive_id}", status_code=204, dependencies=[Depends(require_host)])
def remove_archive(archive_id: ArchiveId, services: ServicesDep) -> Response:
    path = _item(services, archive_id)
    with _archive_use(path, remove=True):
        try:
            update = update_backup_record(path, _archive_stat(path))
            path.unlink(missing_ok=True)
            if update:
                forget_update_backup(path)
        except OSError as exc:
            raise ConflictError("Close any open backup files and try again.", code="backup_remove_failed") from exc
    services.storage.invalidate()
    return Response(status_code=204)


@router.post("/{archive_id}/verify")
def verify_portable(archive_id: ArchiveId, services: ServicesDep) -> ArchiveInfo:
    path = _item(services, archive_id)
    with _archive_use(path):
        entry = _archive_stat(path)
        return _info(path, verify_archive(path), entry)


@router.post("/{archive_id}/restore-copy", status_code=201)
def restore_portable(archive_id: ArchiveId, services: ServicesDep) -> RecoveredCopy:
    path = _item(services, archive_id)
    with _archive_use(path):
        restored = restore_archive(path, _root(services).parent, services.settings.min_free_disk_mb)
    services.storage.invalidate()
    return RecoveredCopy(directory=str(restored))


@router.post("/restore-upload", status_code=201)
async def restore_uploaded(request: Request, services: ServicesDep) -> RecoveredCopy:
    """Restore the selected file into a new library without touching the active library."""
    if not _ARCHIVING.acquire(blocking=False):
        raise ConflictError("Another library backup or restore is in progress.", code="backup_busy")
    try:
        root = _root(services).parent
        root.mkdir(parents=True, exist_ok=True, mode=0o700)
        reserve = services.settings.min_free_disk_mb
        with TemporaryDirectory(dir=root, prefix=".uploading-portable-") as staging:
            archive = Path(staging) / "backup.zip"
            written, _ = await save_request_body(request, archive, reserve_mb=reserve)
            declared = request.headers.get("content-length")
            if declared and (declared.lstrip("0") or "0") != str(written):
                raise ConflictError(
                    "The selected backup file was not copied completely. Choose it again.", code="backup_upload_partial"
                )
            restored = await run_in_threadpool(restore_archive, archive, root, reserve)
            await run_in_threadpool(services.storage.invalidate)
            return RecoveredCopy(directory=str(restored))
    finally:
        _ARCHIVING.release()
