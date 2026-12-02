# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Share the validated assistant action contract between tools and orchestration.

Scope: Context, plan, result, argument validation, and browser action shapes.
Does NOT belong: Model APIs, tool handlers, or permission decisions.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Literal

from pydantic import ConfigDict, Field

from ltts.agent.schemas import Identifier
from ltts.common import ApiModel
from ltts.container import Services


class ToolInput(ApiModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class AssistantContext(ToolInput):
    screen: Literal["library", "reader", "write", "voices", "settings", "other"] = "other"
    document_id: Identifier | None = None
    manuscript_id: Identifier | None = None
    chapter_id: Identifier | None = None
    section_index: int | None = Field(default=None, ge=0, le=100_000)
    segment_index: int | None = Field(default=None, ge=0, le=2_000_000)


class AssistantBrowserAction(ApiModel):
    kind: Literal["navigate", "resume"]
    path: str
    document_id: str | None = None
    voice_id: str | None = None
    segment_index: int | None = None


@dataclass(frozen=True, slots=True)
class ToolOutput:
    summary: str
    data: dict[str, Any] | None = None
    action: AssistantBrowserAction | None = None


@dataclass(frozen=True, slots=True)
class ActionPlan:
    title: str
    preview: str
    execute: Callable[[], ToolOutput]


@dataclass(frozen=True, slots=True)
class ActionContext:
    services: Services
    screen: AssistantContext | None
    selection: str


@dataclass(frozen=True, slots=True)
class Tool:
    name: str
    description: str
    access: Literal["read", "confirm"]
    parameters: dict[str, Any]
    plan: Callable[[ActionContext, dict[str, Any]], ActionPlan]


def tool[Args: ToolInput](
    name: str,
    description: str,
    access: Literal["read", "confirm"],
    arguments: type[Args],
    plan: Callable[[ActionContext, Args], ActionPlan],
) -> Tool:
    return Tool(
        name,
        description,
        access,
        _compact_schema(arguments.model_json_schema()),
        lambda context, supplied: plan(context, arguments.model_validate(supplied)),
    )


def _compact_schema(schema: dict[str, Any]) -> dict[str, Any]:
    """Omit cosmetic model titles while keeping validation fields and types."""
    return {
        key: ({name: _compact_schema(item) for name, item in value.items()} if key == "properties" else value)
        for key, value in schema.items()
        if key != "title"
    }
