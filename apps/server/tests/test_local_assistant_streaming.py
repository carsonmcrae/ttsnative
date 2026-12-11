# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify that a local Assistant stream survives an idle event poll.

Scope: A delayed synthetic generation, token delivery, and cancellation during polling.
Does NOT belong: Vendor runtime setup or the separate custom HTTP transport.
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import Callable
from queue import Empty, Queue
from threading import Event
from types import SimpleNamespace
from typing import Any

import pytest

from ltts import local_assistant as assistant
from ltts.container import Services
from ltts.local_model import ModelCanceledError


def test_idle_stream_poll_preserves_late_tokens(services: Services, monkeypatch: pytest.MonkeyPatch) -> None:
    idle_poll_finished = Event()
    generation_stopped = Event()

    class ObservedQueue(Queue[dict[str, Any] | None]):
        def get(self, block: bool = True, timeout: float | None = None) -> dict[str, Any] | None:
            try:
                return super().get(block, timeout)
            except Empty:
                idle_poll_finished.set()
                raise

    def generate(
        _body: assistant.LocalAssistantTurn,
        _services: Services,
        _messages: list[dict[str, Any]],
        stopped: Event,
        send: Callable[[dict[str, Any]], None],
    ) -> None:
        assert idle_poll_finished.wait(3), "The stream did not poll while waiting for the first token."
        send({"type": "token", "text": "A late reply."})
        if stopped.wait(3):
            generation_stopped.set()
        raise ModelCanceledError()

    monkeypatch.setattr(assistant, "queue", SimpleNamespace(Queue=ObservedQueue, Empty=Empty))
    monkeypatch.setattr(assistant, "_generate_turn", generate)
    messages = [{"role": "user", "content": "Continue the scene."}]
    body = assistant.LocalAssistantTurn(model="local:draft", conversation_id="a" * 32, messages=messages)

    async def read_then_close() -> None:
        stream = assistant._stream_turn(body, services, messages)
        try:
            token = await asyncio.wait_for(anext(stream), 5)
            assert json.loads(token) == {"type": "token", "text": "A late reply."}
        finally:
            await stream.aclose()

    asyncio.run(read_then_close())
    assert generation_stopped.wait(3)
