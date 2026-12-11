# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify the native shutdown boundary shared by the desktop and LAN listeners.

Scope: Previously admitted writes finish, and both callers are refused during draining.
Does NOT belong: Paired-device authorization rules or installing an update.
"""

import asyncio
from typing import Any

from fastapi.testclient import TestClient
from starlette.types import Message, Receive, Scope, Send

from ltts.app import create_app
from ltts.config import Settings
from ltts.container import Services
from ltts.desktop_write_drain import DesktopWriteDrain
from ltts.lifecycle import _notify_desktop_shutdown


def test_desktop_lifespan_drains_the_gate_before_listeners_close(settings: Settings, services: Services) -> None:
    desktop = settings.model_copy(update={"agent_kind": "desktop"})
    app = create_app(desktop, services=services)
    with TestClient(app, client=("127.0.0.1", 50000), headers={"X-LTTS-Client": "web"}) as client:
        assert client.get("/api/health").status_code == 200
        _notify_desktop_shutdown()
        response = client.post("/api/documents/text", json={"text": "Must not be saved."})
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "desktop_stopping"


def test_shutdown_waits_for_in_flight_writes_before_refusing_both_surfaces() -> None:
    async def run() -> None:
        entered = asyncio.Event()
        release = asyncio.Event()
        writes: list[object] = []
        responses: list[int] = []

        async def app(scope: Scope, _receive: Receive, _send: Send) -> None:
            entered.set()
            await release.wait()
            writes.append(scope.get("client"))

        async def send(message: Message) -> None:
            if message["type"] == "http.response.start":
                responses.append(message["status"])

        async def receive() -> dict[str, Any]:
            return {"type": "http.disconnect"}

        host = ("127.0.0.1", 1234)
        lan = ("192.0.2.2", 1234)
        drain = DesktopWriteDrain(app)
        release.set()
        await drain({"type": "lifespan"}, receive, send)
        assert writes == [None]
        writes.clear()
        entered.clear()
        release.clear()
        request = asyncio.create_task(drain({"type": "http", "client": lan}, receive, send))
        await entered.wait()
        shutdown = asyncio.create_task(asyncio.to_thread(drain.stop_and_wait))

        def wait_until_draining() -> bool:
            with drain.condition:
                return drain.condition.wait_for(lambda: drain.stopping, timeout=2)

        assert await asyncio.to_thread(wait_until_draining)
        assert not shutdown.done() and not writes
        for client in (host, lan):
            await drain({"type": "http", "client": client}, receive, send)
        assert responses == [503, 503]
        release.set()
        await asyncio.gather(request, shutdown)
        assert writes == [lan]

    asyncio.run(run())
