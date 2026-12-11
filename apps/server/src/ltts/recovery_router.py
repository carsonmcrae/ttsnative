# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Manage local database checkpoints for the owner of this computer.

Scope: List, create, verify and stage restored SQLite files in private, app-chosen directories.
Does NOT belong: Importing external databases or replacing the running library.
"""

from __future__ import annotations

import json
import re
import shutil
import sqlite3
from collections.abc import Iterator
from contextlib import closing, suppress
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, Request
from fastapi import Path as RoutePath
from pydantic import Field

from ltts.common import ApiModel, ensure_free_space
from ltts.container import ServicesDep
from ltts.db import MIGRATIONS
from ltts.errors import ConflictError, ForbiddenError, NotFoundError
from ltts.recovery_sqlite import DATABASE, check_copy, checkpoint, digest
from ltts.security import TEST_CLIENT
from ltts.speech_api.guard import is_local
from ltts.storage_files import linked

ID = re.compile(r"^schema-\d{1,6}-[0-9a-f]{32}$", re.ASCII)
CheckpointId = Annotated[str, RoutePath(pattern=ID)]


def _local(request: Request, services: ServicesDep) -> None:
    host = request.client.host if request.client else ""
    if is_local(host) or host == "localhost" or (host == TEST_CLIENT and services.settings.env == "test"):
        return
    raise ForbiddenError("Manage checkpoints on the computer running TTSNative.", code="not_allowed_remotely")


router = APIRouter(prefix="/api/recovery", tags=["recovery"], dependencies=[Depends(_local)])


class Manifest(ApiModel):
    format: Literal[1]
    scope: Literal["local-database"]
    created_at: datetime
    source_schema: int = Field(ge=1)
    target_schema: int = Field(ge=1)
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    size: int = Field(gt=0)


class CheckpointInfo(ApiModel):
    id: str
    manifest: Manifest | None
    compatible: bool


class RecoveredCopy(ApiModel):
    directory: str


def _inside(folder: Path, name: str) -> Path:
    path = folder / name
    try:
        anchor = folder.resolve()
        resolved = path.resolve()
    except RuntimeError as exc:
        # Python 3.12 raises RuntimeError for a link loop during resolution.
        raise ConflictError("This recovery path could not be resolved.", code="invalid_checkpoint") from exc
    if resolved.parent != anchor or resolved != anchor / name:
        raise ConflictError("This recovery item points outside its folder.", code="invalid_checkpoint")
    with suppress(FileNotFoundError):
        if linked(path.lstat()):
            raise ConflictError("This recovery item is linked or redirected.", code="invalid_checkpoint")
    return path


def _checkpoints(root: Path) -> Iterator[Path]:
    for item in root.glob("schema-*"):
        if ID.fullmatch(item.name) and item.is_dir():
            yield item


def _manifest(folder: Path) -> Manifest:
    try:
        path = _inside(folder, "manifest.json")
        if path.stat().st_size > 4096:
            raise ValueError
        return Manifest.model_validate(json.loads(path.read_bytes()))
    except (OSError, ValueError) as err:
        raise ConflictError("The recovery manifest is missing or damaged.", code="invalid_checkpoint") from err


def _info(folder: Path) -> CheckpointInfo:
    try:
        manifest = _manifest(folder)
    except ConflictError:
        manifest = None
    return CheckpointInfo(
        id=folder.name, manifest=manifest, compatible=bool(manifest and manifest.source_schema <= len(MIGRATIONS))
    )


@router.get("")
def available(services: ServicesDep) -> list[CheckpointInfo]:
    root = _inside(services.db.path.parent, "recovery")
    result = [_info(_inside(root, item.name)) for item in _checkpoints(root)]
    return sorted(result, key=lambda item: item.manifest.created_at.isoformat() if item.manifest else "", reverse=True)


@router.post("", status_code=201)
def create(services: ServicesDep) -> CheckpointInfo:
    # Serialize manual and automatic checkpoints with migrations and protect the source schema version.
    path = services.db.path
    with closing(sqlite3.connect(path)) as db:
        db.execute("BEGIN IMMEDIATE")
        version = int(db.execute("PRAGMA user_version").fetchone()[0])
        folder = checkpoint(path, version, len(MIGRATIONS))
    services.storage.invalidate()
    return _info(folder)


def _verified(services: ServicesDep, checkpoint_id: str) -> tuple[Path, Manifest]:
    root = _inside(services.db.path.parent, "recovery")
    # A caller selects a known directory entry; only the filesystem supplies the path.
    folder = next((_inside(root, item.name) for item in _checkpoints(root) if item.name == checkpoint_id), None)
    if folder is None:
        raise NotFoundError("This checkpoint could not be found.", code="checkpoint_missing")
    manifest = _manifest(folder)
    if manifest.source_schema > len(MIGRATIONS):
        raise ConflictError("This checkpoint needs a newer TTSNative version.", code="unsupported_checkpoint")
    path = _inside(folder, DATABASE)
    try:
        if path.stat().st_size == manifest.size and digest(path) == manifest.sha256:
            check_copy(path, manifest.source_schema)
            return path, manifest
    except (OSError, sqlite3.DatabaseError) as err:
        raise ConflictError("This checkpoint could not be read.", code="invalid_checkpoint") from err
    raise ConflictError("This checkpoint failed its checksum.", code="checkpoint_checksum")


@router.post("/{checkpoint_id}/verify")
def verify(checkpoint_id: CheckpointId, services: ServicesDep) -> CheckpointInfo:
    path, manifest = _verified(services, checkpoint_id)
    return CheckpointInfo(id=path.parent.name, manifest=manifest, compatible=True)


@router.post("/{checkpoint_id}/restore-copy", status_code=201)
def restore_copy(checkpoint_id: CheckpointId, services: ServicesDep) -> RecoveredCopy:
    source, manifest = _verified(services, checkpoint_id)
    root = _inside(services.db.path.parent, "recovery")
    ensure_free_space(root, manifest.size, services.settings.min_free_disk_mb)
    with TemporaryDirectory(dir=root, prefix=".restoring-") as temporary:
        folder = Path(temporary) / "library"
        folder.mkdir(mode=0o700)
        destination = folder / DATABASE
        shutil.copyfile(source, destination)
        if digest(destination) != manifest.sha256:
            raise ConflictError("The restored copy failed verification.", code="checkpoint_checksum")
        check_copy(destination, manifest.source_schema)
        restored = folder.rename(root / f"restored-{uuid4().hex}")
    services.storage.invalidate()
    return RecoveredCopy(directory=str(restored))
