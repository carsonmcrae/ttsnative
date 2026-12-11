# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Drain admitted desktop HTTP work before shutting down for an installer.

Scope: One gate shared by loopback and LAN listeners, before either listener is stopped.
Does NOT belong: Authorization, backup creation, or starting an installer.
"""

from threading import Condition

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send


class DesktopWriteDrain:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.condition = Condition()
        self.active = 0
        self.stopping = False

    def stop_and_wait(self) -> None:
        with self.condition:
            self.stopping = True
            self.condition.notify_all()
            self.condition.wait_for(lambda: self.active == 0)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        with self.condition:
            admitted = not self.stopping
            if admitted:
                self.active += 1
        if not admitted:
            response = JSONResponse(
                {"error": {"code": "desktop_stopping", "message": "TTSNative is closing. No changes were accepted."}},
                status_code=503,
            )
            await response(scope, receive, send)
            return
        try:
            await self.app(scope, receive, send)
        finally:
            with self.condition:
                self.active -= 1
                self.condition.notify_all()
