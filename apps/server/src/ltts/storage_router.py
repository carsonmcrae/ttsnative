# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Expose host-only storage inspection and cleanup.

Scope: Validate cache limits, inventory requests and individual file removal requests.
Does NOT belong: Inventory measurement, filesystem traversal or cache eviction.
"""

from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request
from pydantic import ConfigDict, Field

from ltts.common import MB, ApiModel
from ltts.container import ServicesDep
from ltts.errors import ForbiddenError
from ltts.media_import_log import AudioImportEvent, list_audio_imports
from ltts.security import TEST_CLIENT
from ltts.speech_api.guard import is_local
from ltts.storage_inventory import Category, StorageOverview, StoragePage
from ltts.synthesis.cache import CleanupResult


def local_peer(request: Request, services: ServicesDep) -> bool:
    host = request.client.host if request.client else ""
    return host == "localhost" or is_local(host) or (host == TEST_CLIENT and services.settings.env == "test")


def require_host(request: Request, services: ServicesDep) -> None:
    if not local_peer(request, services) or services.lan.serving(request.scope):
        raise ForbiddenError("Manage storage on the computer running TTSNative.", code="not_allowed_remotely")


router = APIRouter(prefix="/api/system/storage", tags=["storage"], dependencies=[Depends(require_host)])


class CacheLimit(ApiModel):
    model_config = ConfigDict(extra="forbid")
    limit_mb: Annotated[int, Field(strict=True, ge=64, le=65_536)] | None


class RemoveStorageItem(ApiModel):
    model_config = ConfigDict(extra="forbid")
    category: Literal["exports", "temporary"]
    item_id: str = Field(pattern=r"^[a-f0-9]{64}$")


@router.get("")
def storage_overview(services: ServicesDep) -> StorageOverview:
    cache = services.audio_cache
    return services.storage.overview(cache.stats()["limitBytes"], cache.recommended_bytes)


@router.get("/{category}/items")
def storage_items(
    category: Category,
    services: ServicesDep,
    sort: Literal["size", "recent"] = "size",
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
) -> StoragePage:
    return services.storage.page(category, sort, offset, limit)


@router.get("/audio-imports")
def audio_imports(services: ServicesDep) -> list[AudioImportEvent]:
    with services.db.connect() as conn:
        return list_audio_imports(conn)


@router.put("/cache-limit")
def set_cache_limit(body: CacheLimit, services: ServicesDep) -> CleanupResult:
    result = services.audio_cache.configure(body.limit_mb * MB if body.limit_mb is not None else None)
    services.storage.invalidate()
    return result


@router.post("/cleanup")
def cleanup_item(body: RemoveStorageItem, services: ServicesDep) -> CleanupResult:
    return services.storage.remove(body.category, body.item_id)
