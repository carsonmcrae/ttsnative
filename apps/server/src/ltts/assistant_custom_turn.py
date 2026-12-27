# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Own custom-provider verification and stream lifetimes on the ASGI event loop.

Scope: Explicit consent, activation checks, cancellation and bounded streamed events.
Does NOT belong: Setup credentials, network protocol parsing or native model app tools.
"""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import AsyncIterator, Callable
from contextlib import AbstractContextManager, suppress
from threading import Event
from typing import TYPE_CHECKING, Any

from anyio import CancelScope
from fastapi import Request

from ltts.assistant_setup import require_verified_model
from ltts.assistant_tools import AssistantToolReply
from ltts.container import Services
from ltts.custom_assistant_provider import CustomAssistantProvider, custom_connection_changed
from ltts.errors import AppError, ConflictError, ForbiddenError, safe_traceback
from ltts.local_model import LocalModel, ModelCanceledError, ModelRequest
from ltts.preferences import AssistantVerification

if TYPE_CHECKING:
    from ltts.local_assistant import LocalAssistantTurn

log = logging.getLogger("ltts.assistant_custom_turn")
_HEARTBEAT_SECONDS = 1.0
_SAMPLE = [{"role": "user", "content": "Write one short sentence about a lighthouse."}]


async def _stop_on_disconnect(request: Request, stopped: Event) -> None:
    while True:
        if (await request.receive())["type"] == "http.disconnect":
            stopped.set()
            return


async def verify_custom_model(
    provider: CustomAssistantProvider, model: str, revision: str | None, services: Services, request: Request
) -> LocalModel:
    info = provider.inspect(model)
    if revision != info.digest:
        raise custom_connection_changed()
    stopped = Event()
    with services.custom_assistant.active_request(stopped, revision):
        disconnect = asyncio.create_task(_stop_on_disconnect(request, stopped))
        try:
            await provider.reply(ModelRequest(model, _SAMPLE, cancel=stopped, expected_digest=revision))
            services.preferences.save_assistant_verification(
                AssistantVerification(provider=provider.id, model=info.name, digest=info.digest, tools_verified=False)
            )
        except ModelCanceledError:
            raise ConflictError("The writing connection test stopped.", code="assistant_custom_canceled") from None
        finally:
            await _stop_task(disconnect)
    return info


async def _stop_task(task: asyncio.Task[None]) -> None:
    task.cancel()
    with CancelScope(shield=True), suppress(asyncio.CancelledError):
        await task


def _check_turn(body: LocalAssistantTurn, services: Services, provider: CustomAssistantProvider) -> LocalModel:
    info = provider.inspect(body.model)
    require_verified_model(services, provider, info)
    config, selection = services.preferences.local_assistant_snapshot()
    if not config.enabled or selection is None or selection.revision != info.digest:
        raise ForbiddenError("Choose the verified model to activate it.", code="assistant_custom_activate")
    if body.custom_revision != info.digest:
        raise ForbiddenError("Reload the current writing connection.", code="assistant_verify_model")
    if body.use_app_tools:
        raise ForbiddenError("Custom writing connections support writing only.", code="assistant_actions_disabled")
    if body.confirm_custom_data is not True:
        raise ForbiddenError("Confirm the data to send to the writing endpoint.", code="assistant_custom_consent")
    return info


async def stream_custom_turn(
    body: LocalAssistantTurn,
    services: Services,
    messages: list[dict[str, Any]],
    provider: Callable[[Services], CustomAssistantProvider],
    claim_generation: Callable[[], AbstractContextManager[None]],
) -> AsyncIterator[str]:
    events: asyncio.Queue[dict[str, Any] | None] = asyncio.Queue()
    stopped = Event()

    async def write() -> None:
        try:
            with claim_generation(), services.custom_assistant.active_request(stopped):
                endpoint = provider(services)
                info = _check_turn(body, services, endpoint)
                reply = await endpoint.reply(
                    ModelRequest(
                        body.model,
                        messages,
                        cancel=stopped,
                        expected_digest=info.digest,
                        on_token=lambda text: events.put_nowait({"type": "token", "text": text}),
                    )
                )
                if stopped.is_set():
                    raise ModelCanceledError()
                result = AssistantToolReply(content=reply.content).model_dump(mode="json", by_alias=True)
                events.put_nowait({"type": "result", "reply": result})
        except ModelCanceledError:
            events.put_nowait({"type": "error", "code": "assistant_custom_canceled", "message": "Writing stopped."})
        except AppError as err:
            events.put_nowait({"type": "error", "code": err.code, "message": err.message})
        except Exception as err:  # End the stream with a safe event, never a raw provider error.
            log.exception("Custom writing failed type=%s\n%s", type(err).__name__, safe_traceback(err), exc_info=False)
            events.put_nowait(
                {"type": "error", "code": "assistant_unavailable", "message": "The writing request could not finish."}
            )
        finally:
            events.put_nowait(None)

    task = asyncio.create_task(write())
    try:
        while True:
            try:
                event = await asyncio.wait_for(events.get(), timeout=_HEARTBEAT_SECONDS)
            except TimeoutError:
                # Send while the provider is stalled so ASGI servers that report a disconnect on write can see it.
                yield '{"type":"heartbeat"}\n'
                continue
            if event is None:
                break
            yield json.dumps(event, ensure_ascii=False) + "\n"
    finally:
        stopped.set()
        await _stop_task(task)
