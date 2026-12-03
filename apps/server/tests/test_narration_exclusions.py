# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify ignored phrases are excluded by the shared synthesis and export path.

Scope: Text joins, cast and pause preservation, silent clips, and resumed exports.
Does NOT belong: Range editing or rendering ignored text in the reader.
"""

import numpy as np
import pytest
from fastapi.testclient import TestClient

from conftest import FakeEngine, wait_job
from export_support import pause_after_saving
from ltts.container import Services
from ltts.documents.narration_exclusions import exclude
from test_narration_rules import VOICE, clip, samples


def _book(client: TestClient, text: str) -> str:
    response = client.post("/api/documents/text", json={"text": text})
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


def _ignore(client: TestClient, doc: str, text: str, *phrases: str) -> None:
    url = f"/api/documents/{doc}/ignored-text"
    revision = client.get(url, params={"sectionIndex": 0}).json()["revision"]
    ranges = []
    for phrase in phrases:
        start = text.index(phrase)
        ranges.append({"index": 0, "start": start, "end": start + len(phrase), "expectedText": text})
    response = client.put(
        url, json={"sectionIndex": 0, "expectedRevision": revision, "ignored": True, "ranges": ranges}
    )
    assert response.status_code == 200, response.text


@pytest.mark.parametrize(
    ("text", "ignored", "expected"),
    [
        ("She found [page 12] the letter.", "[page 12]", "She found the letter."),
        ("She found the book[12]near the window.", "[12]", "She found the book near the window."),
        ("She said “discard this” quietly.", "discard this", "She said quietly."),
        ("She found it, [page 12], near the window.", "[page 12]", "She found it, near the window."),
        ("The bluebell rang?", "blue", "The bell rang?"),
        ("The bell rang 😀 just once!", "😀", "The bell rang just once!"),
        ("“Is that yours⁉”", "⁉", "“Is that yours”"),
        ('She said, "Are you [really] coming?"', " [really] ", 'She said, "Are you coming?"'),
        ("Before [“discard this”] after.", "discard this", "Before after."),
        ("([Note]), the rest appears.", "Note", "the rest appears."),
        ("Hello, world.", "Hello", "world."),
        ("“Hello, world!”", "Hello", "“world!”"),
        ("He arrived, eventually.", "eventually", "He arrived."),
        ("He arrived, eventually", "eventually", "He arrived"),
    ],
)
def test_omission_joins_fragments_without_changing_other_text(text: str, ignored: str, expected: str) -> None:
    start = text.index(ignored)
    assert exclude(text, ((start, start + len(ignored)),)) == expected


def test_inline_omissions_keep_the_cast_and_a_manual_pause(
    client: TestClient, engines: dict[str, FakeEngine], services: Services
) -> None:
    text = "Alice [stage] said, “The book [page 12] sits there.”"
    doc = _book(client, text)
    base = f"/api/documents/{doc}"
    assert client.put(base + "/cast", json={"dialogueVoiceId": "chatterbox:alpha"}).status_code == 200
    assert client.put(base + "/styles", json={"indexes": [0], "pauseMs": 800}).status_code == 200
    _ignore(client, doc, text, "[stage]", "[page 12]")
    clip(client, doc, 0)
    assert [call[0] for call in engines["kokoro"].calls] == ["Alice said,"]
    assert [call[0] for call in engines["chatterbox"].calls] == ["The book sits there."]
    _, boundary = services.document_repo.segment(doc, 0)
    plan = services.synthesis.plan_segment(doc, 0, text, VOICE)
    assert services.synthesis.job(plan, text, boundary, 1).pause_seconds == pytest.approx(0.8)

    _ignore(client, doc, text, "The book [page 12] sits there.")
    clip(client, doc, 0)
    assert engines["kokoro"].calls[-1][0] == "Alice said,"
    assert len(engines["chatterbox"].calls) == 1


def test_ineffective_speech_uses_no_engine_even_for_an_old_playback_request(
    client: TestClient, engines: dict[str, FakeEngine], services: Services
) -> None:
    doc = _book(client, "Just this? Another sentence.")
    _ignore(client, doc, "Just this?", "Just this")
    assert services.synthesis.skipped(doc) == {0}
    audio = samples(clip(client, doc, 0))
    assert len(audio) and not audio.any() and not engines["kokoro"].calls
    request = {"documentId": doc, "voiceId": VOICE, "format": "wav"}
    started = client.post("/api/exports", json=request)
    assert started.status_code == 202, started.text
    assert wait_job(client, started.json()["id"])["status"] == "succeeded"
    assert [call[0] for call in engines["kokoro"].calls] == ["Another sentence."]


def test_ignoring_an_entire_quote_leaves_a_single_narrator_clip(
    client: TestClient, engines: dict[str, FakeEngine]
) -> None:
    text = "Alice said, “wait there,” and took the stairs."
    doc = _book(client, text)
    base = f"/api/documents/{doc}"
    assert client.put(base + "/cast", json={"dialogueVoiceId": "chatterbox:alpha"}).status_code == 200
    _ignore(client, doc, text, "wait there,")
    clip(client, doc, 0)
    assert [call[0] for call in engines["kokoro"].calls] == ["Alice said, and took the stairs."]
    assert not engines["chatterbox"].calls


def test_resumed_export_refreshes_only_changed_speech_and_matches_playback(
    client: TestClient, engines: dict[str, FakeEngine], services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    text = "The [page 12] first train."
    doc = _book(client, f"{text} Another train. Last stop.")
    announce = pause_after_saving(monkeypatch, services, after=2)
    started = client.post("/api/exports", json={"documentId": doc, "voiceId": VOICE, "format": "wav"})
    assert started.status_code == 202
    job = started.json()["id"]
    announce(job)
    assert wait_job(client, job)["status"] == "paused"

    _ignore(client, doc, text, "[page 12]")
    assert client.post(f"/api/exports/{job}/resume").status_code == 202
    assert wait_job(client, job)["status"] == "succeeded"
    assert [call[0] for call in engines["kokoro"].calls] == [
        text,
        "Another train.",
        "The first train.",
        "Last stop.",
    ]
    exported = client.get(f"/api/exports/{job}/download")
    np.testing.assert_array_equal(samples(exported), np.concatenate([samples(clip(client, doc, n)) for n in range(3)]))
