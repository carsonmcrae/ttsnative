# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Define the local model boundary used by the TTSNative Assistant.

Scope: Provider lifecycle, capability information, neutral tool calls and reply streaming.
Does NOT belong: Runtime-specific URLs, document access, or tool authorization.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from threading import Event
from typing import Any, Literal, Protocol

from pydantic import Field

from ltts.common import ApiModel

RuntimeState = Literal["missing", "not_running", "needs_update", "cloud_enabled", "network_exposed", "ready"]
LocalProviderName = Literal["ollama", "llama-cpp", "custom"]


class LocalModel(ApiModel):
    name: str
    digest: str | None = None
    size_bytes: int | None = None
    chat: bool = True
    streaming: bool = False
    structured_output: bool = False
    tool_calling: bool = False
    thinking: bool = False
    context_tokens: int | None = None


class LocalRuntime(ApiModel):
    provider: str
    state: RuntimeState
    version: str | None = None
    models: list[LocalModel] = Field(default_factory=list)


@dataclass(frozen=True, slots=True)
class ModelToolCall:
    name: str
    arguments: dict[str, Any]


@dataclass(frozen=True, slots=True)
class ModelReply:
    content: str
    calls: tuple[ModelToolCall, ...] = ()


@dataclass(frozen=True, slots=True)
class ModelRequest:
    model: str
    messages: list[dict[str, Any]]
    tools: list[dict[str, Any]] | None = None
    cancel: Event | None = None
    on_token: Callable[[str], None] | None = None
    expected_digest: str | None = None


class ModelProviderCatalog(Protocol):
    id: str

    def status(self) -> LocalRuntime: ...

    def inspect(self, model: str) -> LocalModel: ...


class LocalModelProvider(ModelProviderCatalog, Protocol):
    def reply(self, request: ModelRequest) -> ModelReply: ...


class ModelCanceledError(Exception):
    """The user stopped a pending generation."""
