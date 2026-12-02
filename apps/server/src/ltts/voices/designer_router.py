# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Expose Voice Designer on the computer running TTSNative.

Scope: Host and request validation, audition job status, WAV previews and saving candidate profiles.
Does NOT belong: Model runtime, background work or profile persistence.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BeforeValidator, ConfigDict, Field

from ltts.common import ApiModel, plain_text
from ltts.container import ServicesDep
from ltts.engines.router import JobId
from ltts.errors import ForbiddenError
from ltts.jobs import JobOut
from ltts.storage_router import local_peer
from ltts.voices.designer import MAX_CANDIDATES
from ltts.voices.profiles import VoiceProfileOut
from ltts.voices.router import WAV_MEDIA_TYPE, ProfileId

_ROUTE = "/api/voice-designer/generations"


def _host(request: Request, services: ServicesDep) -> None:
    if not local_peer(request, services) or services.lan.serving(request.scope):
        raise ForbiddenError("Use Voice Designer on the computer running TTSNative.", code="not_allowed_remotely")


router = APIRouter(prefix=_ROUTE, tags=["voice designer"], dependencies=[Depends(_host)])


def _clean(value: object) -> object:
    return plain_text(" ".join(value.split())) if isinstance(value, str) else value


class DesignRequest(ApiModel):
    model_config = ConfigDict(extra="forbid")
    description: Annotated[str, Field(min_length=5, max_length=300), BeforeValidator(_clean)]
    text: Annotated[str, Field(min_length=15, max_length=200), BeforeValidator(_clean)]
    count: Annotated[int, Field(strict=True, ge=1, le=MAX_CANDIDATES)]


class DesignCandidate(ApiModel):
    id: str
    preview_url: str


class DesignResult(ApiModel):
    job: JobOut
    candidates: list[DesignCandidate]


class SaveCandidate(ApiModel):
    model_config = ConfigDict(extra="forbid")
    candidate_id: str = Field(pattern=r"^[0-9a-f]{32}$")
    name: Annotated[str, Field(min_length=1, max_length=60), BeforeValidator(_clean)]


@router.post("", status_code=202)
def generate(body: DesignRequest, services: ServicesDep) -> JobOut:
    return services.voice_designer.start(body.description, body.text, body.count)


@router.get("/{job_id}")
def generation(job_id: JobId, services: ServicesDep) -> DesignResult:
    job, ids = services.voice_designer.details(job_id)
    return DesignResult(
        job=job,
        candidates=[
            DesignCandidate(id=candidate, preview_url=f"{_ROUTE}/{job_id}/candidates/{candidate}") for candidate in ids
        ],
    )


@router.get(
    "/{job_id}/candidates/{candidate_id}", response_class=Response, responses={200: {"content": {"audio/wav": {}}}}
)
def preview(job_id: JobId, candidate_id: ProfileId, services: ServicesDep) -> Response:
    return Response(services.voice_designer.preview(job_id, candidate_id), media_type=WAV_MEDIA_TYPE)


@router.post("/{job_id}/save", status_code=201)
def save(job_id: JobId, body: SaveCandidate, services: ServicesDep) -> VoiceProfileOut:
    profile = services.voice_designer.save(job_id, body.candidate_id, body.name)
    services.storage.invalidate()
    return profile
