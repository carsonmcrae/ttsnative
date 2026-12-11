# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Bind approved automation operations to the same FastAPI contract as the app.

Scope: Native aliases, owner confirmation, and the input schema for each MCP/CLI operation.
Does NOT belong: Feature validation, networking or general-purpose request forwarding.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Iterable
from typing import Any

from fastapi import APIRouter, Depends, FastAPI, Request
from fastapi.routing import APIRoute

from ltts.agent.operation_map import OPERATIONS, Operation
from ltts.errors import ForbiddenError

PREFIX = "/api/agent/v1"
CONFIRM_HEADER = "x-ltts-confirm-operation"
PARAMETER = re.compile(r"\{([a-z][a-z0-9_]*)\}")
SCHEMA_REF = "#/components/schemas/"


def _path(operation: Operation) -> str:
    parameters = PARAMETER.finditer(operation.source)
    return "/".join([f"/actions/{operation.name}", *(item[0] for item in parameters)])


def _confirmed(operation: Operation) -> Callable[[Request], None]:
    def confirm(request: Request) -> None:
        if request.headers.getlist(CONFIRM_HEADER) != [operation.name]:
            raise ForbiddenError(
                "The owner must approve this operation.",
                code="operation_confirmation_required",
            )

    return confirm


def _object(properties: dict[str, Any], required: list[str]) -> dict[str, Any]:
    schema: dict[str, Any] = {"type": "object", "properties": properties, "additionalProperties": False}
    if required:
        schema["required"] = required
    return schema


def _local_refs(value: Any, models: dict[str, Any], definitions: dict[str, Any]) -> Any:
    """Copy only reachable schemas and keep all references local to one MCP tool's schema."""
    if isinstance(value, list):
        return [_local_refs(item, models, definitions) for item in value]
    if not isinstance(value, dict):
        return value
    result = {}
    for key, item in value.items():
        if key == "discriminator":
            continue  # The oneOf branches already contain the JSON Schema discriminator constants.
        if key == "$ref" and item.startswith(SCHEMA_REF):
            name = item.removeprefix(SCHEMA_REF)
            if name not in definitions:
                definitions[name] = {}
                definitions[name] = _local_refs(models[name], models, definitions)
            result[key] = f"#/$defs/{name}"
        else:
            result[key] = _local_refs(item, models, definitions)
    return result


def schema_with_local_refs(value: dict[str, Any], models: dict[str, Any]) -> dict[str, Any]:
    definitions: dict[str, Any] = {}
    schema: dict[str, Any] = _local_refs(value, models, definitions)
    if definitions:
        schema["$defs"] = definitions
    return schema


def _input_schema(spec: dict[str, Any], models: dict[str, Any]) -> dict[str, Any]:
    properties: dict[str, Any] = {}
    required = []
    for section in ("path", "query"):
        params = [param for param in spec.get("parameters", []) if param["in"] == section]
        if params:
            names = [param["name"] for param in params if param.get("required")]
            properties[section] = _object({param["name"]: param["schema"] for param in params}, names)
            if names:
                required.append(section)
    body = spec.get("requestBody", {})
    content = body.get("content", {}).get("application/json")
    if content:
        properties["body"] = content["schema"]
        if body.get("required"):
            required.append("body")
    return schema_with_local_refs(_object(properties, required), models)


def describe_operations(spec: dict[str, Any]) -> list[dict[str, Any]]:
    """Build the input contract used by both the private catalog and the inventory."""
    models = spec.get("components", {}).get("schemas", {})
    result = []
    for operation in OPERATIONS:
        original = spec["paths"][operation.source][operation.method.lower()]
        result.append(
            {
                "name": operation.name,
                "description": original.get("description") or original["summary"],
                "method": operation.method,
                "route": _path(operation),
                "access": operation.access,
                "transfer": operation.transfer,
                "network": operation.network,
                "inputSchema": _input_schema(original, models),
            }
        )
    return result


def operation_routes(routers: Iterable[APIRouter]) -> dict[tuple[str, str], APIRoute]:
    return {
        (route.path, method): route
        for router in routers
        for route in router.routes
        if isinstance(route, APIRoute)
        for method in (route.methods or ())
    }


def add_operations(app: FastAPI, guard: Callable[..., Any], routers: Iterable[APIRouter]) -> None:
    routes = operation_routes(routers)
    for operation in OPERATIONS:
        route = routes[operation.source, operation.method]
        dependencies = [Depends(guard), *route.dependencies]
        if operation.access == "confirm":
            dependencies.append(Depends(_confirmed(operation)))
        app.add_api_route(
            f"{PREFIX}{_path(operation)}",
            route.endpoint,
            methods=[operation.method],
            status_code=route.status_code,
            response_class=route.response_class,
            response_model=route.response_model,
            response_model_exclude_none=route.response_model_exclude_none,
            dependencies=dependencies,
            include_in_schema=False,
        )

    @app.get(PREFIX + "/operations", dependencies=[Depends(guard)], include_in_schema=False)
    def operations() -> dict[str, Any]:
        return {"catalogVersion": 1, "operations": describe_operations(app.openapi())}
