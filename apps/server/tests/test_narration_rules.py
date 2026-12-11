# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify per-book narration rules through import, playback, previews, and exports.

Scope: Revision checks, rule precedence, preview audio, cache reuse, and export cues.
Does NOT belong: Parser-specific emphasis extraction or reader UI interactions.
"""

import zipfile
from io import BytesIO
from pathlib import Path
from typing import Any

import numpy as np
import pytest
import soundfile as sf
from defusedxml import ElementTree
from fastapi.testclient import TestClient
from httpx import Response

from conftest import SAMPLE_RATE, FakeEngine, wait_job
from export_support import pause_after_saving
from ltts.audio import PAUSE_SECONDS
from ltts.container import Services
from ltts.documents.narration_rules import RuleEffects
from ltts.documents.styling import PartPlan, SegmentPlan
from ltts.engines.base import SPEAKING_PACE
from ltts.exports.workspace import ExportWorkspace
from ltts.lan.policy import brief, open_to_unpaired, refused_remotely
from ltts.synthesis.render import render
from ltts.synthesis.service import ClientGoneError

VOICE = "kokoro:alpha"
MARKDOWN = b"# Chapter\n\nA **bold** choice. An *italic* choice. A ***combined*** choice.\n\nA new paragraph."


def upload(client: TestClient, text: bytes = MARKDOWN) -> str:
    response = client.post("/api/documents/upload", params={"filename": "Draft.md"}, content=text)
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


def rule(trigger: str, value: float, *, enabled: bool = True) -> dict[str, Any]:
    return {"trigger": trigger, "value": value, "enabled": enabled}


def save(client: TestClient, url: str, *rules: dict[str, Any]) -> dict[str, Any]:
    current = client.get(url).json()
    response = client.put(url, json={"rules": rules, "expectedRevision": current["revision"]})
    assert response.status_code == 200, response.text
    return dict(response.json())


def clip(client: TestClient, doc: str, index: int, voice: str = VOICE, pace: float = 1.0) -> Response:
    response = client.get(f"/api/documents/{doc}/segments/{index}/audio", params={"voice": voice, "pace": pace})
    assert response.status_code == 200, response.text
    return response


def samples(response: Response) -> np.ndarray:
    audio, rate = sf.read(BytesIO(response.content), dtype="int16")
    assert rate == SAMPLE_RATE
    return audio


@pytest.fixture
def pace_voice(engines: dict[str, FakeEngine], monkeypatch: pytest.MonkeyPatch) -> FakeEngine:
    engine = engines["kokoro"]
    info = engine.info
    monkeypatch.setattr(engine, "info", lambda: info().model_copy(update={"controls": [SPEAKING_PACE]}))
    return engine


def test_book_rules_are_independent_and_guard_concurrent_updates(client: TestClient, services: Services) -> None:
    first = f"/api/documents/{upload(client)}/narration-rules"
    second = f"/api/documents/{upload(client, b'A different draft.')}/narration-rules"
    empty = client.get(first).json()
    assert empty["rules"] == []
    saved = save(client, first, rule("italic", 0.75, enabled=False), rule("bold", 1.2))
    assert client.get(first).json() == saved and client.get(second).json() == empty
    assert [row["trigger"] for row in saved["rules"]] == ["bold", "italic"]
    assert save(client, first, *saved["rules"]) == saved
    assert client.put(first, json={"expectedRevision": empty["revision"], "rules": []}).status_code == 409
    assert save(client, first) == empty
    assert client.get(f"/api/documents/{'0' * 32}/narration-rules").status_code == 404
    assert (
        client.put(
            f"/api/documents/{'0' * 32}/narration-rules", json={"expectedRevision": empty["revision"], "rules": []}
        ).status_code
        == 404
    )

    save(client, first, rule("heading", 0))
    assert client.delete(first.removesuffix("/narration-rules")).status_code == 204
    with services.db.connect() as conn:
        assert conn.execute("SELECT count(*) FROM document_narration_rules").fetchone()[0] == 0


@pytest.mark.parametrize(
    "rules",
    [
        [rule("bold", 1.23)],
        [rule("italic", 3)],
        [rule("paragraph", 10001)],
        [rule("heading", 0.5)],
        [{**rule("heading", 300), "emphasis": "subtle"}],
        [rule("bold", 1.2), rule("bold", 0.8)],
        [rule("unknown", 1)],
    ],
)
def test_only_supported_combinations_are_accepted(client: TestClient, rules: list[dict[str, Any]]) -> None:
    url = f"/api/documents/{upload(client)}/narration-rules"
    revision = client.get(url).json()["revision"]
    assert client.put(url, json={"rules": rules, "expectedRevision": revision}).status_code == 422
    assert client.get(url).json() == {"rules": [], "revision": revision}


def test_playback_export_and_cache_share_the_rules(client: TestClient, pace_voice: FakeEngine) -> None:
    doc = upload(client)
    url = f"/api/documents/{doc}/narration-rules"
    ordinary = [clip(client, doc, index) for index in range(5)]
    assert [call[2] for call in pace_voice.calls] == [1.0] * 5
    save(client, url, rule("bold", 1.25), rule("italic", 0.75), rule("paragraph", 400), rule("heading", 200))
    styled = [clip(client, doc, index) for index in range(5)]
    assert [call[2] for call in pace_voice.calls[5:]] == [1.0, 1.25, 0.75, 1.25, 1.0]
    assert all(a.headers["X-Audio-Url"] != b.headers["X-Audio-Url"] for a, b in zip(ordinary, styled, strict=True))
    assert len(samples(styled[0])) - len(samples(ordinary[0])) == SAMPLE_RATE // 5
    assert len(samples(styled[4])) - len(samples(ordinary[4])) == 2 * SAMPLE_RATE // 5

    job = wait_job(
        client, client.post("/api/exports", json={"documentId": doc, "voiceId": VOICE, "format": "wav"}).json()["id"]
    )
    assert job["status"] == "succeeded"
    exported = client.get(f"/api/exports/{job['id']}/download")
    assert exported.status_code == 200
    assert len(pace_voice.calls) == 10  # export reused the exact playback clips
    np.testing.assert_array_equal(samples(exported), np.concatenate([samples(audio) for audio in styled]))

    save(client, url, rule("bold", 1.25, enabled=False), rule("italic", 0.75))
    assert clip(client, doc, 1).headers["X-Audio-Url"] == ordinary[1].headers["X-Audio-Url"]
    assert clip(client, doc, 2).headers["X-Audio-Url"] == styled[2].headers["X-Audio-Url"]
    assert clip(client, doc, 3).headers["X-Audio-Url"] != styled[3].headers["X-Audio-Url"]
    assert pace_voice.calls[-1][2] == 0.75
    save(client, url, rule("paragraph", 0))
    assert clip(client, doc, 4).headers["X-Audio-Url"] == ordinary[4].headers["X-Audio-Url"]


def test_resumed_export_captions_exclude_added_pauses_and_reuse_unchanged_parts(
    client: TestClient, services: Services, pace_voice: FakeEngine, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    doc = upload(client, b"First train. A second train.\n\nLast stop.")
    announce = pause_after_saving(monkeypatch, services, after=2)
    # A finishing export from another library must not count toward this job's pause.
    ExportWorkspace(tmp_path / "unrelated-export").save(0, "b" * 64, np.zeros(32, dtype=np.float32), SAMPLE_RATE)
    started = client.post("/api/exports", json={"documentId": doc, "voiceId": VOICE, "format": "wav", "captions": True})
    assert started.status_code == 202
    job_id = started.json()["id"]
    announce(job_id)
    assert wait_job(client, job_id)["status"] == "paused"
    assert len(pace_voice.calls) == 2

    save(client, f"/api/documents/{doc}/narration-rules", rule("paragraph", 2500))
    assert client.post(f"/api/exports/{job_id}/resume").status_code == 202
    assert wait_job(client, job_id)["status"] == "succeeded"
    assert [call[0] for call in pace_voice.calls] == [
        "First train.",
        "A second train.",
        "A second train.",
        "Last stop.",
    ]
    response = client.get(f"/api/exports/{job_id}/download")
    with zipfile.ZipFile(BytesIO(response.content)) as archive:
        srt = next(name for name in archive.namelist() if name.endswith(".srt"))
        timings = [line for line in archive.read(srt).decode().splitlines() if " --> " in line]
    assert timings == [
        "00:00:00,000 --> 00:00:00,400",
        "00:00:00,680 --> 00:00:01,180",
        "00:00:04,300 --> 00:00:04,633",
    ]


def test_read_along_cues_exclude_heading_pause_and_honor_manual_zero(client: TestClient) -> None:
    doc = upload(client, b"# First train\n\nA second train.\n\nLast stop.")
    save(client, f"/api/documents/{doc}/narration-rules", rule("heading", 2500), rule("paragraph", 2000))
    manual = client.put(f"/api/documents/{doc}/styles", json={"indexes": [1], "pauseMs": 0})
    assert manual.status_code == 200
    started = client.post("/api/exports", json={"documentId": doc, "voiceId": VOICE, "format": "epub"})
    assert started.status_code == 202
    job_id = started.json()["id"]
    assert wait_job(client, job_id)["status"] == "succeeded"
    response = client.get(f"/api/exports/{job_id}/download")
    with zipfile.ZipFile(BytesIO(response.content)) as archive:
        overlay = ElementTree.fromstring(archive.read("OEBPS/smil/c001.smil"))
    timings = [
        (audio.get("clipBegin"), audio.get("clipEnd")) for audio in overlay.iter("{http://www.w3.org/ns/SMIL}audio")
    ]
    assert timings == [
        ("0:00:00.000", "0:00:00.367"),
        ("0:00:03.487", "0:00:03.987"),
        ("0:00:03.987", "0:00:04.320"),
    ]


def test_manual_style_and_pause_win_without_touching_voices(
    client: TestClient, services: Services, pace_voice: FakeEngine, engines: dict[str, FakeEngine]
) -> None:
    doc = upload(client)
    url = f"/api/documents/{doc}/narration-rules"
    save(client, url, {**rule("italic", 0.75), "emphasis": "moderate"}, rule("paragraph", 800))
    manual = client.put(f"/api/documents/{doc}/styles", json={"indexes": [3], "style": "calm", "pauseMs": 0})
    assert manual.status_code == 200
    text, boundary = services.document_repo.segment(doc, 3)
    plan = services.synthesis.plan_segment(doc, 3, text, VOICE)
    assert (plan.style, plan.pause_ms, plan.rules) == ("calm", 0, RuleEffects())
    manual_audio = clip(client, doc, 3)
    assert float(manual_audio.headers["X-Audio-Duration"]) == pytest.approx(len(text) / 30, abs=0.001)
    assert pace_voice.calls[-1][2] == 1.0

    client.put(f"/api/documents/{doc}/styles", json={"indexes": [2], "voiceId": "chatterbox:alpha"})
    clip(client, doc, 2)
    assert engines["chatterbox"].calls[-1][:3] == ("An italic choice.", "alpha", 1.0)
    snapshot = services.synthesis.narration_rules_snapshot(doc)
    save(client, url)
    text, boundary = services.document_repo.segment(doc, 4)
    saved_plan = services.synthesis.plan_segment(doc, 4, text, VOICE, rule_snapshot=snapshot)
    assert services.synthesis.job(saved_plan, text, boundary, 1).pause_ms == 2000
    # An export may still be holding a sentence removed by an edit while it was rendering.
    assert services.synthesis.plan_segment(doc, 9, "Former text.", VOICE, rule_snapshot=snapshot).rules == RuleEffects()
    empty_snapshot = services.synthesis.narration_rules_snapshot(doc)
    save(client, url, rule("paragraph", 100))
    assert services.synthesis.plan_segment(doc, 4, text, VOICE, rule_snapshot=empty_snapshot).rules == RuleEffects()


def test_preview_compares_draft_rule_to_original_and_rejects_unsupported_pace(
    client: TestClient, pace_voice: FakeEngine
) -> None:
    doc = upload(client)
    url = f"/api/documents/{doc}/narration-rules/preview"
    body = {"rule": rule("bold", 1.5, enabled=False), "voiceId": VOICE, "pace": 1.6}
    adjusted = client.post(url, json=body)
    original = client.post(url, json={**body, "original": True})
    assert adjusted.status_code == original.status_code == 200
    assert [call[2] for call in pace_voice.calls] == [2.0, 1.6]
    assert len(samples(adjusted)) < len(samples(original))
    assert client.post(url, json={**body, "pace": 2.0}).headers["X-Audio-Url"] == adjusted.headers["X-Audio-Url"]
    unsupported = client.post(url, json={**body, "voiceId": "chatterbox:alpha"})
    assert unsupported.status_code == 409 and unsupported.json()["error"]["code"] == "pace_unsupported"
    pause = {**body, "rule": rule("heading", 450)}
    gap = client.post(url, json=pause)
    ordinary = client.post(url, json={**pause, "original": True})
    assert len(samples(gap)) - len(samples(ordinary)) == 10_800
    assert client.get(url.removesuffix("/preview")).json()["rules"] == []
    assert not refused_remotely("GET", url.removesuffix("/preview"))
    assert not refused_remotely("PUT", url.removesuffix("/preview"))
    assert not refused_remotely("POST", url)
    assert not open_to_unpaired("POST", url) and brief("POST", url)


def test_preview_keeps_supported_pace_when_rule_has_legacy_gain(client: TestClient, pace_voice: FakeEngine) -> None:
    doc = upload(client)
    preview = f"/api/documents/{doc}/narration-rules/preview"
    body = {"rule": {**rule("italic", 1.25), "emphasis": "subtle"}, "voiceId": VOICE, "pace": 1}
    paced = client.post(preview, json=body)
    ordinary = client.post(preview, json={**body, "original": True})
    assert paced.status_code == ordinary.status_code == 200
    assert pace_voice.calls[0][0] == pace_voice.calls[1][0]
    assert [call[2] for call in pace_voice.calls] == [1.25, 1.0]


def test_preview_disconnect_releases_request(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    doc = upload(client)

    async def gone(*_args: Any) -> None:
        raise ClientGoneError

    monkeypatch.setattr(services.synthesis, "render", gone)
    response = client.post(
        f"/api/documents/{doc}/narration-rules/preview",
        json={"rule": rule("paragraph", 400), "voiceId": VOICE, "pace": 1.0},
    )
    assert response.status_code == 499


def test_mixed_cast_uses_automatic_pace_only_on_capable_voices(
    services: Services, pace_voice: FakeEngine, engines: dict[str, FakeEngine]
) -> None:
    parts = (PartPlan("She asked,", VOICE), PartPlan("Is that your book?", "chatterbox:alpha"))
    regular = services.synthesis.job(SegmentPlan(VOICE, parts=parts), "", "sentence", 1.0)
    adjusted = services.synthesis.job(
        SegmentPlan(VOICE, parts=parts, rules=RuleEffects(pace_scale=0.8)), "", "sentence", 1.0
    )
    assert regular.key() != adjusted.key()
    render(adjusted)
    assert pace_voice.calls[-1][:3] == ("She asked,", "alpha", 0.8)
    assert engines["chatterbox"].calls[-1][:3] == ("Is that your book?", "alpha", 1.0)


def test_prefetched_exclusions_keep_pronunciation_and_rules(
    client: TestClient, pace_voice: FakeEngine, services: Services
) -> None:
    document = upload(client, b"Before [Bael] *Kael* departs.")
    base = f"/api/documents/{document}"
    save(client, base + "/narration-rules", rule("italic", 0.75), rule("paragraph", 500))
    for word, spoken in (("Kael", "Kayl"), ("Bael", "Bayl")):
        response = client.post("/api/pronunciations", json={"word": word, "sayAs": spoken, "documentId": document})
        assert response.status_code == 201, response.text

    original = clip(client, document, 0)
    ordinary_text, _, ordinary_pace, _ = pace_voice.calls[-1]
    assert ordinary_text == "Before [Bayl] Kayl departs." and ordinary_pace == 0.75
    url = base + "/ignored-text"
    revision = client.get(url, params={"sectionIndex": 0}).json()["revision"]
    body = {
        "sectionIndex": 0,
        "expectedRevision": revision,
        "ignored": True,
        "ranges": [{"index": 0, "start": 7, "end": 13, "expectedText": "Before [Bael] Kael departs."}],
    }
    changed = client.put(url, json=body)
    assert changed.status_code == 200, changed.text
    prefetched = client.get(base + "/segments/0/audio", params={"voice": VOICE, "prefetch": True})
    assert prefetched.status_code == 200, prefetched.text
    assert pace_voice.calls[-1][0] == "Before Kayl departs."
    assert pace_voice.calls[-1][2] == ordinary_pace
    assert prefetched.headers["X-Audio-Url"] == clip(client, document, 0).headers["X-Audio-Url"]
    assert prefetched.headers["X-Audio-Url"] != original.headers["X-Audio-Url"]
    written, boundary = services.document_repo.segment(document, 0)
    plan = services.synthesis.plan_segment(document, 0, written, VOICE)
    assert services.synthesis.job(plan, written, boundary, 1).pause_seconds == pytest.approx(
        PAUSE_SECONDS[boundary] + 0.5
    )

    restored = client.put(url, json={**body, "expectedRevision": changed.json()["revision"], "ignored": False})
    assert restored.status_code == 200, restored.text
    assert original.content == clip(client, document, 0).content
    assert len(pace_voice.calls) == 2
