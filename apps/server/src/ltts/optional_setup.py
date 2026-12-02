# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Hand optional Windows Setup selections to TTSNative.

Scope: Reads and acknowledges a bounded marker from the desktop installer on the owning computer.
Does NOT belong: Starting downloads, running installers, or changing installed components.
"""

from __future__ import annotations

from pathlib import Path
from typing import Literal, cast

from fastapi import APIRouter, Depends, Request

from ltts.common import ApiModel
from ltts.container import ServicesDep
from ltts.errors import ForbiddenError
from ltts.storage_router import local_peer

Component = Literal["piper", "chatterbox", "qwen-designer", "kokoro-cuda", "local-assistant"]
_COMPONENTS = ("piper", "chatterbox", "qwen-designer", "kokoro-cuda", "local-assistant")
_MARKER_NAME = "setup-components.txt"
_MAX_MARKER = 256


class SetupComponents(ApiModel):
    selected: list[Component]


def _host(request: Request, services: ServicesDep) -> None:
    if not local_peer(request, services) or services.lan.serving(request.scope):
        raise ForbiddenError("Manage optional components on this computer.", code="not_allowed_remotely")


router = APIRouter(prefix="/api/setup/components", tags=["optional setup"], dependencies=[Depends(_host)])


def _marker(services: ServicesDep) -> Path | None:
    if services.settings.agent_kind != "desktop":
        return None
    return services.settings.resolved_data_dir.parent / _MARKER_NAME


@router.get("")
def setup_components(services: ServicesDep) -> SetupComponents:
    path = _marker(services)
    if path is None or path.is_symlink():
        return SetupComponents(selected=[])
    try:
        with path.open("rb") as stream:
            data = stream.read(_MAX_MARKER + 1)
        if len(data) > _MAX_MARKER:
            return SetupComponents(selected=[])
        lines = data.decode("ascii").splitlines()
        if not lines or lines[0] != "TTSNative-components-1":
            return SetupComponents(selected=[])
        selected = [cast(Component, choice) for choice in _COMPONENTS if choice in lines[1:]]
    except (OSError, UnicodeError):
        selected = []
    return SetupComponents(selected=selected)


@router.delete("")
def acknowledge_setup(services: ServicesDep) -> SetupComponents:
    path = _marker(services)
    if path is not None:
        path.unlink(missing_ok=True)
    return SetupComponents(selected=[])
