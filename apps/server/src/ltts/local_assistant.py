# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: The optional, loopback-only writing assistant for an existing Ollama runtime.

Scope: Checks verified local-only mode and installed models before sending any text.
Does NOT belong: Installing Ollama or models, executing model output, or storing conversations.
"""

from __future__ import annotations

import json
import re
import threading
from typing import Any, Literal

import httpx
from fastapi import APIRouter, Depends, Request
from pydantic import ConfigDict, Field

from ltts.common import ApiModel
from ltts.container import ServicesDep
from ltts.errors import AppError, BusyError, EngineUnavailableError, ForbiddenError
from ltts.preferences import LocalAssistantConfig
from ltts.storage_router import local_peer

OLLAMA_ORIGIN = "http://127.0.0.1:11434"
_MAX_RESPONSE = 2 * 1024 * 1024
_MAX_CONTEXT_CHARS = 24_000
_MODEL_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_./-]*(?::[A-Za-z0-9][A-Za-z0-9_.-]*)?")
_GENERATING = threading.Lock()


def _host(request: Request, services: ServicesDep) -> None:
    if not local_peer(request, services) or services.lan.serving(request.scope):
        raise ForbiddenError("Use the local assistant on the computer running TTSNative.", code="not_allowed_remotely")


router = APIRouter(prefix="/api/local-assistant", tags=["local assistant"], dependencies=[Depends(_host)])


class LocalAssistantModels(ApiModel):
    models: list[str]


class LocalAssistantMessage(ApiModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=8_000)


class LocalAssistantChat(ApiModel):
    model_config = ConfigDict(extra="forbid")

    model: str = Field(min_length=1, max_length=160)
    messages: list[LocalAssistantMessage] = Field(min_length=1, max_length=12)
    selected_text: str = Field(default="", max_length=8_000)


class LocalAssistantReply(ApiModel):
    content: str


def _unavailable(message: str) -> EngineUnavailableError:
    return EngineUnavailableError(message, code="assistant_unavailable")


def _connect() -> httpx.Client:
    return httpx.Client(base_url=OLLAMA_ORIGIN, trust_env=False, follow_redirects=False, timeout=120.0)


def _request(client: httpx.Client, method: str, path: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    try:
        timeout = 120.0 if path == "/api/chat" else 5.0
        with client.stream(method, path, json=payload, timeout=timeout) as response:
            response.raise_for_status()
            raw = bytearray()
            for chunk in response.iter_bytes(chunk_size=16_384):
                if len(raw) + len(chunk) > _MAX_RESPONSE:
                    raise _unavailable("Ollama returned more information than the assistant can read.")
                raw.extend(chunk)
        data = json.loads(raw)
    except httpx.TimeoutException:
        raise _unavailable("Ollama took too long to respond. Try a smaller model.") from None
    except httpx.HTTPStatusError:
        if path == "/api/status":
            raise _unavailable("Update Ollama to a version that reports whether cloud features are disabled.") from None
        raise _unavailable("Ollama could not complete this request. Check that the model is installed.") from None
    except httpx.RequestError:
        raise _unavailable("Start Ollama on this computer and try again.") from None
    except (ValueError, RecursionError):
        raise _unavailable("Ollama returned an unreadable response.") from None
    if not isinstance(data, dict):
        raise _unavailable("Ollama returned an unreadable response.")
    return data


def _require_local(client: httpx.Client) -> None:
    cloud = _request(client, "GET", "/api/status").get("cloud")
    if not isinstance(cloud, dict) or cloud.get("disabled") is not True:
        raise _unavailable("Disable Ollama cloud features and restart Ollama before using the local assistant.")


def _is_local_model(name: object, details: dict[str, Any]) -> bool:
    return (
        isinstance(name, str)
        and len(name) <= 160
        and _MODEL_NAME.fullmatch(name) is not None
        and ".." not in name
        and not name.casefold().endswith((":cloud", "-cloud"))
        and not details.get("remote_host")
        and not details.get("remote_model")
    )


def _installed_models(client: httpx.Client) -> list[str]:
    models = _request(client, "GET", "/api/tags").get("models")
    if not isinstance(models, list):
        raise _unavailable("Ollama did not return a list of installed models.")
    return sorted({row["name"] for row in models if isinstance(row, dict) and _is_local_model(row.get("name"), row)})


def _require_enabled(services: ServicesDep) -> None:
    if not services.preferences.local_assistant().enabled:
        raise ForbiddenError("Enable the local assistant in Settings first.", code="assistant_disabled")


@router.get("/settings")
def assistant_settings(services: ServicesDep) -> LocalAssistantConfig:
    return services.preferences.local_assistant()


@router.put("/settings")
def save_assistant_settings(body: LocalAssistantConfig, services: ServicesDep) -> LocalAssistantConfig:
    return services.preferences.set_local_assistant(body)


@router.get("/models")
def list_assistant_models(services: ServicesDep) -> LocalAssistantModels:
    _require_enabled(services)
    with _connect() as client:
        _require_local(client)
        return LocalAssistantModels(models=_installed_models(client))


def _conversation(body: LocalAssistantChat) -> list[dict[str, str]]:
    if body.messages[-1].role != "user" or not body.messages[-1].content.strip():
        raise AppError("Write a message before asking the assistant.", code="assistant_empty_message")
    if sum(len(message.content) for message in body.messages) + len(body.selected_text) > _MAX_CONTEXT_CHARS:
        raise AppError(
            "This conversation is too long. Start a new one or use a smaller selection.", code="assistant_context_limit"
        )
    system = "Help the user write, revise, and proofread. Keep your reply concise unless asked for more."
    messages = [{"role": "system", "content": system}]
    messages.extend(message.model_dump() for message in body.messages)
    if body.selected_text.strip():
        messages[-1]["content"] += "\n\nSelected manuscript excerpt for reference:\n" + body.selected_text
    return messages


@router.post("/chat")
def assistant_chat(body: LocalAssistantChat, services: ServicesDep) -> LocalAssistantReply:
    _require_enabled(services)
    messages = _conversation(body)
    if not _GENERATING.acquire(blocking=False):
        raise BusyError("The local assistant is already working on a request. Wait for it to finish.")
    try:
        with _connect() as client:
            _require_local(client)
            if body.model not in _installed_models(client):
                raise AppError("Choose an installed local model.", code="assistant_model_unavailable")
            details = _request(client, "POST", "/api/show", {"model": body.model})
            if not _is_local_model(body.model, details):
                raise AppError("Choose an installed local model.", code="assistant_model_unavailable")
            reply = _request(
                client,
                "POST",
                "/api/chat",
                {"model": body.model, "messages": messages, "stream": False, "options": {"num_predict": 768}},
            ).get("message")
    finally:
        _GENERATING.release()
    if not isinstance(reply, dict) or not isinstance(reply.get("content"), str) or not reply["content"].strip():
        raise _unavailable("The model did not return text. Try a different local model.")
    return LocalAssistantReply(content=reply["content"][:8_000])
