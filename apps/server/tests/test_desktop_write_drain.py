# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify the native shutdown boundary shared by the desktop and LAN listeners.

Scope: Previously admitted writes finish, and both callers are refused during draining.
Does NOT belong: Paired-device authorization rules or installing an update.
"""

import asyncio
from typing import Any

from starlette.types import Message, Receive, Scope, Send

from ltts.desktop_write_drain import DesktopWriteDrain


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
