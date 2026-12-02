# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify that a Cast Review correction changes only its selected quote."""

from typing import Any

import pytest
from fastapi.testclient import TestClient

from conftest import FakeEngine, wait_job
from ltts.container import Services
from ltts.documents.quote_overrides import QUOTE_SPEAKERS, CastLineUpdate, QuoteTarget
from ltts.errors import ConflictError
from test_cast_workflow import manuscript


def _target(quote: dict[str, Any]) -> dict[str, Any]:
    return {key: quote[key] for key in ("start", "end", "text")}


@pytest.mark.parametrize("mode", ["playback", "mp3"])
def test_one_corrected_quote_changes_playback_and_exports(
    client: TestClient, engines: dict[str, FakeEngine], monkeypatch: pytest.MonkeyPatch, mode: str
) -> None:
    doc = manuscript(client, "“No,” Ada says, and Mara replies, “Wait.”")
    root = f"/api/documents/{doc}"
    review = f"{root}/cast/review"
    kokoro: FakeEngine = engines["kokoro"]
    narrator = kokoro.voices()[0]
    replacement = narrator.model_copy(update={"id": "kokoro:beta"})
    monkeypatch.setattr(kokoro, "voices", lambda: [narrator, replacement])
    for name, voice in [("Ada", narrator.id), ("Mara", "chatterbox:alpha"), ("Edda", replacement.id)]:
        assert client.put(f"{root}/characters", json={"name": name, "voiceId": voice}).status_code == 200

    before = client.get(review).json()["lines"][0]
    assert [(quote["text"], quote["speaker"]) for quote in before["quotes"]] == [("No,", "Ada"), ("Wait.", "Mara")]
    revision = client.get(f"{root}/styles").json()["revision"]
    update = {"quote": _target(before["quotes"][0]), "speaker": "Edda", "expectedSpeaker": None}
    response = client.put(f"{review}/{before['index']}", json=update)
    assert response.status_code == 204, response.json()
    changed = client.get(review).json()["lines"][0]
    assert changed["detectedSpeakers"] == ["Edda", "Mara"]
    assert [(quote["speaker"], quote["source"], quote["manualSpeaker"]) for quote in changed["quotes"]] == [
        ("Edda", "manual", "Edda"),
        ("Mara", "detected", None),
    ]
    assert client.get(f"{root}/styles").json()["revision"] != revision
    assert {result["name"] for result in client.get(f"{root}/sections/0/characters").json()} == {"Edda", "Mara"}

    if mode == "playback":
        audio = client.get(f"{root}/segments/0/audio", params={"voice": narrator.id})
        assert audio.status_code == 200 and audio.content.startswith(b"RIFF")
    else:
        queued = client.post("/api/exports", json={"documentId": doc, "voiceId": narrator.id, "format": mode})
        assert queued.status_code == 202
        job = wait_job(client, queued.json()["id"])
        assert job["status"] == "succeeded", job
        assert client.get(f"/api/exports/{job['id']}/download").headers["content-type"] == "audio/mpeg"

    assert [call[:2] for call in engines["chatterbox"].calls] == [("Wait.", "alpha")]
    assert [call[:2] for call in kokoro.calls] == [("No,", "beta"), ("Ada says, and Mara replies,", "alpha")]

    update.update(speaker=None, expectedSpeaker="Edda")
    assert client.put(f"{review}/{before['index']}", json=update).status_code == 204
    assert client.get(review).json()["lines"][0]["quotes"] == before["quotes"]
    assert client.get(f"{root}/styles").json()["revision"] == revision


def test_correction_conflicts_leave_other_saved_quotes_intact(client: TestClient, services: Services) -> None:
    doc = manuscript(client, "“Wait,” she whispers, “and listen.”")
    root = f"/api/documents/{doc}"
    review = f"{root}/cast/review"
    line = client.get(review, params={"unassigned": True}).json()["lines"][0]
    route = f"{review}/{line['index']}"
    first, second = map(_target, line["quotes"])
    assert client.put(route, json={"quote": first, "speaker": "Ada"}).status_code == 204
    assert client.get(review, params={"unassigned": True}).json()["total"] == 1
    conflict = client.put(route, json={"quote": first, "speaker": "Ben", "expectedSpeaker": None})
    assert (conflict.status_code, conflict.json()["error"]["code"]) == (409, "speaker_changed")
    changed_quote = client.put(route, json={"quote": {**second, "text": "misread"}, "speaker": "Ben"})
    assert (changed_quote.status_code, changed_quote.json()["error"]["code"]) == (409, "quote_changed")

    # Exact text from the narration is still not a valid quote selection.
    text = line["text"]
    narration = "she whispers,"
    start = text.index(narration)
    misplaced = {"text": narration, "start": start, "end": start + len(narration)}
    assert client.put(route, json={"quote": misplaced, "speaker": "Ben"}).json()["error"]["code"] == "quote_changed"
    valid = QuoteTarget(**second)
    with pytest.raises(ConflictError, match="quoted text changed"):
        services.styling.correct_quote(doc, line["index"], "Earlier revision", valid, CastLineUpdate(speaker="Ben"))
    assert client.put(route, json={"quote": second, "speaker": ""}).status_code == 204
    assert client.get(review, params={"unassigned": True}).json()["total"] == 0
    saved = client.get(review).json()["lines"][0]["quotes"]
    assert [(quote["speaker"], quote["manualSpeaker"]) for quote in saved] == [("Ada", "Ada"), (None, "")]
    assert client.put(route, json={"quote": second, "speaker": None, "expectedSpeaker": ""}).status_code == 204
    assert client.get(review, params={"q": "Ada"}).json()["total"] == 1


def test_quote_overrides_keep_narrator_and_legacy_controls(client: TestClient, services: Services) -> None:
    doc = manuscript(client, "“No,” Ada says.")
    root = f"/api/documents/{doc}"
    review = f"{root}/cast/review"
    line = client.get(review).json()["lines"][0]
    route = f"{review}/{line['index']}"
    quote = _target(line["quotes"][0])
    voices = {"Ada": "kokoro:beta", "Edda": "chatterbox:alpha"}
    assert client.put(f"{root}/cast", json={"splitDialogue": False}).status_code == 200
    assert client.put(route, json={"speaker": "Ada"}).status_code == 204

    def plan():
        return services.styling.plan(doc, line["index"], line["text"], "kokoro:alpha", voices)

    assert (plan().voice_id, plan().parts) == ("kokoro:beta", ())
    assert client.put(route, json={"quote": quote, "speaker": "Edda"}).status_code == 204
    assert [(part.text, part.voice_id) for part in plan().parts] == [
        ("No,", "chatterbox:alpha"),
        ("Ada says.", "kokoro:alpha"),
    ]
    assert client.put(route, json={"quote": quote, "speaker": ""}).status_code == 204
    assert (plan().voice_id, plan().parts) == ("kokoro:alpha", ())
    saved = client.get(review).json()["lines"][0]
    assert (saved["source"], saved["speaker"], saved["quotes"][0]["manualSpeaker"]) == ("manual", "Ada", "")
    assert client.put(route, json={"quote": quote, "speaker": None}).status_code == 204
    assert plan().voice_id == "kokoro:beta"
    services.styling.annotate(doc, line["index"], QUOTE_SPEAKERS, '{"1:4":["Go,","Edda"]}')
    assert plan().voice_id == "kokoro:beta"
    assert client.get(review).json()["lines"][0]["quotes"][0]["manualSpeaker"] is None
    with pytest.raises(ValueError, match="invalid quote_speakers annotation"):
        services.styling.annotate(doc, line["index"], QUOTE_SPEAKERS, '"Edda"')

    segment = client.get(f"{root}/sections/0").json()["segments"][0]
    edited = client.post(
        f"{root}/edits",
        json={"sectionIndex": 0, "paragraphIndex": segment["paragraphIndex"], "expectedVersion": 0, "text": "“Go.”"},
    )
    assert edited.status_code == 200, edited.text
    # A retained quote target from before an edit cannot change the speaker of new text.
    services.styling.annotate(doc, line["index"], QUOTE_SPEAKERS, '{"1:4":["No,","Edda"]}')
    edited_line = client.get(review).json()["lines"][0]
    assert edited_line["quotes"] == [] and edited_line["speaker"] == "Ada"
    assert {row["name"] for row in client.get(f"{root}/sections/0/characters").json()} == {"Ada"}
