# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Engine, voice-library and background-job endpoints.

Scope: List engines with capabilities and install state, start/cancel installs, updates and repairs, uninstall, list
all voices (built-in and custom), and read/cancel jobs.
Does NOT belong: Voice-profile creation (``voices/router.py``).
"""

from __future__ import annotations

from typing import Annotated, cast

from fastapi import APIRouter, Depends, Path, Request, Response
from pydantic import ConfigDict, Field

from ltts.common import ENGINE_ID_SEGMENT, ApiModel
from ltts.container import ServicesDep
from ltts.engines.base import DevicePreference, EngineInfo, EnginePerformance, VoiceInfo
from ltts.engines.chatterbox import ChatterboxEngine
from ltts.engines.chatterbox_startup import IdleChoice, LoadPhase
from ltts.errors import ForbiddenError
from ltts.jobs import JobOut
from ltts.security import TEST_CLIENT
from ltts.speech_api.guard import is_local

router = APIRouter(prefix="/api", tags=["engines"])
EngineId = Annotated[str, Path(pattern=rf"^{ENGINE_ID_SEGMENT}$", max_length=40)]
JobId = Annotated[str, Path(pattern=r"^[0-9a-f]{32}$")]


class InstallRequest(ApiModel):
    option: str | None = Field(default=None, max_length=40, pattern=r"^[a-z0-9\-]+$")


class DeviceRequest(ApiModel):
    preference: DevicePreference


class AcceleratorInstallRequest(ApiModel):
    model_config = ConfigDict(extra="forbid")
    confirmed_bytes: Annotated[int, Field(strict=True, gt=0)]


def _require_host(request: Request, services: ServicesDep) -> None:
    host = request.client.host if request.client else ""
    local = host == "localhost" or is_local(host) or (host == TEST_CLIENT and services.settings.env == "test")
    if not local or services.lan.serving(request.scope):
        raise ForbiddenError("Manage runtimes on the computer running TTSNative.", code="not_allowed_remotely")


class IdleRequest(ApiModel):
    model_config = ConfigDict(extra="forbid")
    idle: IdleChoice


class ChatterboxStartup(ApiModel):
    phase: LoadPhase
    idle: IdleChoice


@router.get("/engines/chatterbox/startup")
def chatterbox_startup(services: ServicesDep) -> ChatterboxStartup:
    engine = cast(ChatterboxEngine, services.engines.get("chatterbox"))
    return ChatterboxStartup(phase=engine.startup.phase, idle=engine.startup.idle_choice)


@router.put("/engines/chatterbox/startup", dependencies=[Depends(_require_host)])
def set_chatterbox_idle(body: IdleRequest, services: ServicesDep) -> ChatterboxStartup:
    engine = cast(ChatterboxEngine, services.engines.get("chatterbox"))
    engine.startup.set_idle(body.idle)
    return chatterbox_startup(services)


@router.get("/engines")
def list_engines(services: ServicesDep) -> list[EngineInfo]:
    return services.engines.infos()


@router.put("/engines/{engine_id}/performance", dependencies=[Depends(_require_host)])
def set_engine_preference(engine_id: EngineId, body: DeviceRequest, services: ServicesDep) -> EnginePerformance:
    return services.engines.set_preference(engine_id, body.preference)


@router.post("/engines/kokoro/accelerator", status_code=202, dependencies=[Depends(_require_host)])
def install_accelerator(body: AcceleratorInstallRequest, services: ServicesDep) -> JobOut:
    return services.engines.install_accelerator(body.confirmed_bytes)


@router.delete("/engines/kokoro/accelerator", status_code=204, dependencies=[Depends(_require_host)])
def uninstall_accelerator(services: ServicesDep) -> Response:
    services.engines.uninstall_accelerator()
    return Response(status_code=204)


@router.post("/engines/{engine_id}/install", status_code=202)
def install_engine(engine_id: EngineId, body: InstallRequest, services: ServicesDep) -> JobOut:
    return services.engines.install(engine_id, body.option)


@router.post("/engines/{engine_id}/update", status_code=202)
def update_engine(engine_id: EngineId, services: ServicesDep) -> JobOut:
    return services.engines.update(engine_id)


@router.post("/engines/{engine_id}/repair", status_code=202)
def repair_engine(engine_id: EngineId, services: ServicesDep) -> JobOut:
    return services.engines.repair(engine_id)


@router.delete("/engines/{engine_id}", status_code=204)
def uninstall_engine(engine_id: EngineId, services: ServicesDep) -> Response:
    services.engines.uninstall(engine_id)
    services.audio_cache.clear()
    return Response(status_code=204)


@router.get("/voices")
def list_voices(services: ServicesDep) -> list[VoiceInfo]:
    return services.engines.voices()


@router.get("/jobs")
def list_jobs(services: ServicesDep) -> list[JobOut]:
    return services.jobs.list_recent()


@router.get("/jobs/{job_id}")
def get_job(job_id: JobId, services: ServicesDep) -> JobOut:
    return services.jobs.get(job_id)


@router.post("/jobs/{job_id}/cancel")
def cancel_job(job_id: JobId, services: ServicesDep) -> JobOut:
    return services.jobs.cancel(job_id)
