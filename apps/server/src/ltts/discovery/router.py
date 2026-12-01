# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Expose read-only local search to the app and authenticated agents.

Scope: Query bounds, cancellation on disconnect and delegation to the local search service.
Does NOT belong: Query logging, provider requests or authentication policy.
"""

from __future__ import annotations

import asyncio
from threading import Event
from typing import Annotated

from fastapi import APIRouter, Query, Request
from fastapi.concurrency import run_in_threadpool

from ltts.container import ServicesDep
from ltts.discovery.ranking import MAX_QUERY_LENGTH
from ltts.discovery.search import DiscoveryResults, search

router = APIRouter(prefix="/api/discovery", tags=["discovery"])


async def _watch_disconnect(request: Request, disconnected: Event) -> None:
    while True:
        if (await request.receive())["type"] == "http.disconnect":
            disconnected.set()
            return


@router.get("/search")
async def discover(
    request: Request,
    services: ServicesDep,
    q: Annotated[str, Query(max_length=MAX_QUERY_LENGTH)],
    limit: Annotated[int, Query(ge=1, le=10)] = 5,
) -> DiscoveryResults:
    """Find documents, passages, voices, characters, saved casts, bookmarks, tags and pronunciations."""
    disconnected = Event()
    async with asyncio.TaskGroup() as tasks:
        watcher = tasks.create_task(_watch_disconnect(request, disconnected))
        worker = tasks.create_task(run_in_threadpool(search, services, q, limit, disconnected))
        try:
            result = await worker
        finally:
            watcher.cancel()
    return result
