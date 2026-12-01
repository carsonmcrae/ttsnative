# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify Voice Designer generation and saved voice behavior through the host API.

Scope: Input and host checks, retention, sharing, saved voice resolution, engine interlocks and backup.
Does NOT belong: Performance testing or qualification of the real model and inference hardware.
"""

from __future__ import annotations

import io
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from threading import Event
from typing import Any
from zipfile import ZipFile

import numpy as np
import pytest
from fastapi import Request
from fastapi.testclient import TestClient

from conftest import FakeEngine, speech_like, wait_job, wav_bytes
from lan_support import FakeListener, paired
from ltts.config import Settings
from ltts.container import Services
from ltts.db import Database
from ltts.engines.base import DESIGNER_ENGINE, VoiceInfo
from ltts.errors import BusyError, ForbiddenError
from ltts.jobs import JobContext
from ltts.voices import designer as drafts
from ltts.voices.designer_router import _host

ROUTE = "/api/voice-designer/generations"
INPUT = {
    "description": "A warm reading voice with a steady cadence.",
    "text": "The gulls called beyond the harbor.",
    "count": 2,
}
REFERENCE = wav_bytes(speech_like(1.25))


class DesignerStub(FakeEngine):
    def __init__(self) -> None:
        super().__init__(DESIGNER_ENGINE)
        self.generations: list[tuple[str, str]] = []

    def generate_candidate(self, description: str, text: str, output: Path) -> None:
        self.generations.append((description, text))
        output.write_bytes(REFERENCE)

    def voices(self) -> list[VoiceInfo]:
        return [voice.model_copy(update={"id": f"{DESIGNER_ENGINE}:harbor-narrator"}) for voice in super().voices()]


@pytest.fixture
def designer() -> DesignerStub:
    return DesignerStub()


@pytest.fixture
def engines(designer: DesignerStub) -> dict[str, FakeEngine]:
    return {"kokoro": FakeEngine(), "chatterbox": FakeEngine("chatterbox", cloning=True), DESIGNER_ENGINE: designer}


def submit(client: TestClient, count: int = 2) -> str:
    response = client.post(ROUTE, json={**INPUT, "count": count})
    assert response.status_code == 202, response.text
    return str(response.json()["id"])


def finished(client: TestClient, count: int = 2) -> tuple[str, list[dict[str, str]]]:
    job = submit(client, count)
    assert wait_job(client, job)["status"] == "succeeded"
    response = client.get(f"{ROUTE}/{job}")
    assert response.status_code == 200, response.text
    return job, list(response.json()["candidates"])


def save(client: TestClient, job: str, candidate: dict[str, str], name: str = "Harbor") -> dict[str, Any]:
    response = client.post(f"{ROUTE}/{job}/save", json={"candidateId": candidate["id"], "name": name})
    assert response.status_code == 201, response.text
    return dict(response.json())


def test_synthetic_voice_uses_exact_audition_and_survives_backup_and_rename(
    client: TestClient, services: Services, designer: DesignerStub
) -> None:
    job, candidates = finished(client)
    assert len(candidates) == 2 and candidates[0]["id"] != candidates[1]["id"]
    assert designer.generations == [(INPUT["description"], INPUT["text"])] * 2
    assert services.jobs.get(job).payload == {"count": 2, "key": None}
    assert services.jobs.get(job).result == {"count": 2}
    preview = client.get(candidates[0]["previewUrl"])
    assert preview.status_code == 200 and preview.content == REFERENCE
    assert preview.headers["content-type"] == "audio/wav" and preview.headers["cache-control"] == "no-store"
    profile = save(client, job, candidates[0], "  Harbor  ")
    identifier, voice_id = profile["id"], profile["voiceId"]
    profile_path = f"/api/voice-profiles/{identifier}"
    assert profile["name"] == "Harbor" and profile["consentedAt"] is None
    assert profile["kind"] == profile["source"] == "designed" and profile["engineId"] == DESIGNER_ENGINE
    assert not profile["fineTuned"] and not profile["canTune"] and not profile["canRefine"]
    assert services.voices.reference_path(identifier).read_bytes() == REFERENCE
    assert save(client, job, candidates[0], "Repeated")["name"] == "Harbor"
    assert len(client.get("/api/voice-profiles").json()) == 1
    assert client.patch(profile_path, json={"name": "Lighthouse"}).json()["name"] == "Lighthouse"
    assert (
        client.patch(profile_path, json={"delivery": "expressive"}).json()["error"]["code"]
        == "voice_source_unsupported"
    )
    assert client.post(f"{profile_path}/matched-voice").json()["error"]["code"] == "voice_source_unsupported"
    assert client.get(f"{profile_path}/export?confirm=true").json()["error"]["code"] == "designer_share_unsupported"
    fresh = client.post(f"/api/voices/{voice_id}/preview", json={"text": "Read an original sample for this preview."})
    assert fresh.status_code == 200 and fresh.content != REFERENCE
    spec = designer.specs[-1]
    assert spec.reference_path == services.voices.reference_path(identifier)
    assert spec.conditioning_path and spec.conditioning_path.read_text(encoding="utf-8") == INPUT["text"]
    archive_route = "/api/recovery/archives"
    archive = client.post(archive_route, json={"scope": "essential"})
    assert archive.status_code == 201, archive.text
    binary = client.get(f"{archive_route}/{archive.json()['id']}/download").content
    with ZipFile(io.BytesIO(binary)) as backup:
        assert backup.read(f"voices/{identifier}/reference.wav") == REFERENCE
        assert backup.read(f"voices/{identifier}/reference.txt").decode() == INPUT["text"]
        assert not any("voice-designer" in name for name in backup.namelist())
    restored = client.post(f"{archive_route}/{archive.json()['id']}/restore-copy")
    assert restored.status_code == 201, restored.text
    recovered = Path(restored.json()["directory"])
    with Database(recovered / "ltts.sqlite3").connect() as copy:
        assert copy.execute("SELECT count(*) FROM jobs WHERE kind = 'voice-design'").fetchone()[0] == 0
        row = copy.execute("SELECT name, kind, voice_file FROM voice_profiles WHERE id = ?", (identifier,)).fetchone()
        assert tuple(row) == ("Lighthouse", "designed", "reference.txt")
    assert (recovered / "voices" / identifier / "reference.txt").read_text(encoding="utf-8") == INPUT["text"]
    assert client.delete(profile_path).status_code == 204
    assert not services.voices.reference_path(identifier).exists()


def test_lan_uses_saved_voice_but_cannot_generate_save_or_fetch_references(
    client: TestClient, services: Services, designer: DesignerStub
) -> None:
    job, candidates = finished(client, 1)
    profile = save(client, job, candidates[0])
    designer.ready = False
    catalog = client.get("/api/voices").json()
    created = next(voice for voice in catalog if voice["id"] == profile["voiceId"])
    assert not created["available"] and "Qwen3-TTS" in created["credit"]
    designer.ready = True
    services.lan.listener = FakeListener()  # type: ignore[assignment]
    phone = paired(client, services)
    assert phone.post(ROUTE, json=INPUT).status_code == 403
    assert phone.get(f"{ROUTE}/{job}").status_code == 403
    assert phone.get(candidates[0]["previewUrl"]).status_code == 403
    assert (
        phone.post(f"{ROUTE}/{job}/save", json={"candidateId": candidates[0]["id"], "name": "Spare"}).status_code == 403
    )
    assert phone.get(f"/api/voice-profiles/{profile['id']}/reference").status_code == 403
    assert (
        phone.post(f"/api/voices/{profile['voiceId']}/preview", json={"text": "A new line to read."}).status_code == 200
    )


def test_bundled_designer_id_works_in_voice_and_document_routes(client: TestClient, services: Services) -> None:
    identifier = client.post("/api/documents/text", json={"title": "Book", "text": INPUT["text"]}).json()["id"]
    document = f"/api/documents/{identifier}"
    voice = "qwen-designer:harbor-narrator"
    assert client.post(f"/api/voices/{voice}/preview", json={"text": INPUT["text"]}).status_code == 200
    assert client.get(f"{document}/segments/0/audio", params={"voice": voice}).status_code == 200
    take = client.post(f"{document}/segments/0/takes", json={"voiceId": voice})
    assert take.status_code == 409 and take.json()["error"]["code"] == "take_not_supported"
    assert client.put(f"{document}/styles", json={"voiceId": voice, "indexes": [0]}).status_code == 200
    assert client.put(f"{document}/cast", json={"dialogueVoiceId": voice}).status_code == 200
    assert client.post("/api/pronunciation-preview", json={"text": "harbor", "voiceId": voice}).status_code == 200
    services.lan.listener = FakeListener()  # type: ignore[assignment]
    phone = paired(client, services)
    assert phone.post(f"/api/voices/{voice}/preview", json={"text": INPUT["text"]}).status_code == 200
    invalid = "qwen--designer:harbor-narrator"
    assert phone.post(f"/api/voices/{invalid}/preview", json={"text": INPUT["text"]}).status_code == 403
    for voice_id in (
        invalid,
        "qwen-designer-:harbor-narrator",
        "Qwen-designer:harbor-narrator",
        f"qwen-designer:{'a' * 110}",
    ):
        assert client.get(f"{document}/segments/0/audio", params={"voice": voice_id}).status_code == 422


def test_generation_validates_input_engine_and_job_identity(client: TestClient, designer: DesignerStub) -> None:
    for invalid in (
        {"count": True},
        {"count": 4},
        {"description": 42},
        {"description": "\u200b     "},
        {"text": "Too short"},
    ):
        assert client.post(ROUTE, json={**INPUT, **invalid}).status_code == 422
    designer.ready = False
    missing = client.post(ROUTE, json=INPUT)
    assert missing.status_code == 503 and missing.json()["error"]["code"] == "engine_not_installed"
    unrelated = client.post("/api/engines/chatterbox/install", json={}).json()["id"]
    assert client.get(f"{ROUTE}/{unrelated}").status_code == 404


@pytest.mark.parametrize("output_kind", ["missing", "unreadable", "oversize", "rate", "too_short", "too_long"])
def test_generation_rejects_invalid_waves_and_cleans_up(
    client: TestClient,
    services: Services,
    designer: DesignerStub,
    monkeypatch: pytest.MonkeyPatch,
    output_kind: str,
) -> None:
    def invalid(_description: str, _text: str, target: Path) -> None:
        if output_kind == "unreadable":
            target.write_bytes(b"not a WAV")
        elif output_kind == "oversize":
            with target.open("wb") as handle:
                handle.truncate(drafts._MAX_BYTES + 1)
        elif output_kind == "rate":
            target.write_bytes(wav_bytes(speech_like(1, rate=16_000), rate=16_000))
        elif output_kind == "too_short":
            target.write_bytes(wav_bytes(speech_like(0.1)))
        elif output_kind == "too_long":
            target.write_bytes(wav_bytes(np.zeros(24_000 * 60 + 1, dtype=np.float32)))

    monkeypatch.setattr(designer, "generate_candidate", invalid)
    job = submit(client, 1)
    assert wait_job(client, job)["errorCode"] == "invalid_audition"
    assert not (services.settings.path("tmp", "voice-designer") / job).exists()


def test_missing_candidate_files_return_not_found(client: TestClient, services: Services) -> None:
    job, candidates = finished(client, 1)
    candidate = candidates[0]
    (services.settings.path("tmp", "voice-designer") / job / f"{candidate['id']}.wav").unlink()
    assert client.get(candidate["previewUrl"]).status_code == 404
    assert client.post(f"{ROUTE}/{job}/save", json={"candidateId": candidate["id"], "name": "Voice"}).status_code == 404


def test_generation_serializes_other_heavy_voice_work_and_engine_changes(
    client: TestClient, services: Services, designer: DesignerStub, monkeypatch: pytest.MonkeyPatch
) -> None:
    running = Event()
    finish = Event()

    def generate(_description: str, _text: str, target: Path) -> None:
        running.set()
        assert finish.wait(20)
        target.write_bytes(REFERENCE)

    monkeypatch.setattr(designer, "generate_candidate", generate)
    job = submit(client)
    try:
        assert running.wait(10) and client.get(f"{ROUTE}/{job}").json()["candidates"] == []
        assert client.post(ROUTE, json=INPUT).status_code == 429
        with pytest.raises(BusyError):
            services.jobs.submit("voice-build", {}, lambda _context: {})
        for action in ("install", "repair", "update"):
            reply = client.post(f"/api/engines/{DESIGNER_ENGINE}/{action}", json={"option": "default"})
            assert reply.status_code == 409 and reply.json()["error"]["code"] == "engine_busy"
        assert client.delete(f"/api/engines/{DESIGNER_ENGINE}").status_code == 409
        client.post(f"/api/jobs/{job}/cancel")
    finally:
        finish.set()
    assert wait_job(client, job)["status"] == "canceled"
    assert not (services.settings.path("tmp", "voice-designer") / job).exists()


def test_generation_waits_for_engine_install(
    client: TestClient, designer: DesignerStub, monkeypatch: pytest.MonkeyPatch
) -> None:
    finish = Event()

    def install(_context: JobContext, option: str | None) -> dict[str, Any]:
        assert finish.wait(20)
        return {"option": option}

    monkeypatch.setattr(designer, "install", install)
    reply = client.post(f"/api/engines/{DESIGNER_ENGINE}/install", json={"option": "default"})
    try:
        assert reply.status_code == 202
        assert client.post(ROUTE, json=INPUT).json()["error"]["code"] == "engine_busy"
    finally:
        finish.set()
    assert wait_job(client, reply.json()["id"])["status"] == "succeeded"


def test_drafts_expire_with_count_and_time_without_removing_saved_profiles(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    first, candidates = finished(client, 1)
    profile = save(client, first, candidates[0])
    second, _ = finished(client, 1)
    third, remaining = finished(client, 1)
    assert client.get(f"{ROUTE}/{first}").json()["candidates"] == []
    assert client.get(candidates[0]["previewUrl"]).status_code == 404
    assert client.get(f"{ROUTE}/{second}").json()["candidates"]
    monkeypatch.setattr(drafts, "time", type("Time", (), {"monotonic": staticmethod(lambda: float("inf"))}))
    assert client.get(remaining[0]["previewUrl"]).status_code == 404
    assert not (services.settings.path("tmp", "voice-designer") / third).exists()
    assert client.get(f"/api/voice-profiles/{profile['id']}/reference").content == REFERENCE


def test_save_rejects_unavailable_and_unknown_candidates_with_profile_capacity(
    client: TestClient, settings: Settings
) -> None:
    settings.max_voice_profiles = 1
    job, candidates = finished(client)
    assert client.post(f"{ROUTE}/{job}/save", json={"candidateId": "f" * 32, "name": "Unknown"}).status_code == 404
    assert client.post(f"{ROUTE}/{job}/save", json={"candidateId": candidates[0]["id"], "name": " "}).status_code == 422
    first = save(client, job, candidates[0])
    assert save(client, job, candidates[0])["id"] == first["id"]
    second = client.post(f"{ROUTE}/{job}/save", json={"candidateId": candidates[1]["id"], "name": "Second"})
    assert second.json()["error"]["code"] == "voice_limit"


def test_failed_profile_commit_removes_published_files_and_leaves_audition_retryable(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    job, candidates = finished(client, 1)
    candidate_id = candidates[0]["id"]
    original_connect = services.db.connect

    @contextmanager
    def fail_commit() -> Iterator[sqlite3.Connection]:
        with original_connect() as connection:
            yield connection
            if connection.in_transaction:
                raise sqlite3.OperationalError("database commit failed")

    with monkeypatch.context() as patch:
        patch.setattr(services.db, "connect", fail_commit)
        with pytest.raises(sqlite3.OperationalError):
            services.voice_designer.save(job, candidate_id, "Not saved")
    assert not services.voices.reference_path(candidate_id).exists()
    assert save(client, job, candidates[0])["id"] == candidate_id


def test_private_route_dependency_does_not_trust_a_forwarded_lan_name(
    services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    request = Request({"type": "http", "client": ("192.0.2.80", 45000)})
    with pytest.raises(ForbiddenError):
        _host(request, services)
    monkeypatch.setattr(services.lan, "serving", lambda _scope: True)
    request = Request({"type": "http", "client": ("127.0.0.1", 45000)})
    with pytest.raises(ForbiddenError):
        _host(request, services)
