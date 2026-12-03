# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify author controls against the shared cast service and database.

Scope: Explicit aliases, reusable casts, context search and compare-and-set corrections.
Does NOT belong: Linguistic recognition quality and audio decoder tests.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from conftest import FakeEngine, wait_job
from ltts.container import Services
from ltts.documents.cast_aliases import MAX_ALIASES


def manuscript(client: TestClient, text: str) -> str:
    response = client.post("/api/documents/text", json={"title": "Lanterns at Hollowgate", "text": text})
    assert response.status_code == 201
    return str(response.json()["id"])


def render_cast(client: TestClient, document_id: str, voice: str, mode: str) -> None:
    if mode == "playback":
        audio = client.get(f"/api/documents/{document_id}/segments/0/audio", params={"voice": voice})
        assert audio.status_code == 200 and audio.content.startswith(b"RIFF")
        return

    queued = client.post("/api/exports", json={"documentId": document_id, "voiceId": voice, "format": mode})
    assert queued.status_code == 202
    job = wait_job(client, queued.json()["id"])
    assert job["status"] == "succeeded", job
    audio = client.get(f"/api/exports/{job['id']}/download")
    assert audio.status_code == 200 and audio.headers["content-type"] == "audio/mpeg"


def test_aliases_are_book_scoped_and_reused_in_a_saved_cast(client: TestClient, services: Services) -> None:
    text = "Beyond the door, the prince counts the keys.\n\nThe prince says, “The old oath still binds us.”"
    first, second = manuscript(client, text), manuscript(client, text)
    root = f"/api/documents/{first}"
    options = f"{root}/characters/aliases"
    voice = "chatterbox:alpha"
    assert client.put(f"{root}/characters", json={"name": "Wolf Prince", "voiceId": voice}).status_code == 200
    before = client.get(f"{root}/styles").json()["revision"]
    prior = client.get(f"{root}/cast/review").json()["lines"][0]
    updated = client.put(options, json={"name": "Wolf Prince", "aliases": [" the  prince "]})
    assert updated.status_code == 200
    row = next(row for row in updated.json() if row["name"] == "Wolf Prince")
    assert (row["aliases"], row["lines"], row["voiceId"]) == (["the prince"], 1, voice)
    assert client.get(f"{root}/styles").json()["revision"] != before

    review = client.get(f"{root}/cast/review", params={"q": "Wolf Prince", "section": 0}).json()["lines"][0]
    assert review["speaker"] == "Wolf Prince"
    assert review["before"] == "Beyond the door, the prince counts the keys."
    index = review["index"]
    assert index == prior["index"] and review["text"] == prior["text"]
    assert client.get(f"{root}/cast/review", params={"q": "unknown-mark"}).json()["total"] == 0
    assert client.get(f"{root}/cast/review", params={"section": 17}).json()["total"] == 0
    past_end = client.get(f"{root}/cast/review", params={"offset": 1}).json()
    assert (past_end["lines"], past_end["total"]) == ([], 1)
    assert client.get(f"/api/documents/{second}/cast/review").json()["lines"][0]["speaker"] != "Wolf Prince"

    spoken, _ = services.document_repo.segment(first, index)
    plan = services.synthesis.plan_segment(first, index, spoken, "kokoro:alpha")
    assert [(piece.text, piece.voice_id) for piece in plan.parts] == [
        ("The prince says,", "kokoro:alpha"),
        ("The old oath still binds us.", voice),
    ]
    response = client.post(f"{root}/cast-presets", json={"name": "Hollowgate series"})
    assert response.status_code == 201
    preset = response.json()
    assert preset["aliases"] == {"the prince": "Wolf Prince"}
    assert preset["characters"] == {"Wolf Prince": voice}
    assert client.get("/api/cast-presets").json() == [preset]
    target = f"/api/documents/{second}"
    applied = client.post(f"{target}/cast-presets/{preset['id']}/apply")
    assert applied.status_code == 200
    assert [(row["name"], row["voiceId"], row["aliases"]) for row in applied.json()] == [
        ("Wolf Prince", voice, ["the prince"]),
    ]
    assert client.get(f"{target}/cast/review").json()["lines"][0]["speaker"] == "Wolf Prince"

    # An explicit sentence correction survives later alias edits.
    assert client.put(f"{root}/cast/review/{index}", json={"speaker": "Alda"}).status_code == 204
    assert client.put(options, json={"name": "Wolf Prince", "aliases": []}).status_code == 200
    saved = client.get(f"{root}/cast/review").json()["lines"][0]
    assert (saved["source"], saved["speaker"]) == ("manual", "Alda")


def test_shared_voice_does_not_merge_speakers_and_explicit_aliases_ground_an_exchange(client: TestClient) -> None:
    text = "\n\n".join(
        (
            "“The ridge is clear,” Imani says.",
            "“I will pass,” Rainer replies.",
            "“Hold the gate.”",
            "“I heard you,” the Harbour Captain answers.",
        )
    )
    document = f"/api/documents/{manuscript(client, text)}"
    actors = f"{document}/characters"
    for name in ("Rainer", "Harbour Captain"):
        assert client.put(actors, json={"name": name, "voiceId": "chatterbox:alpha"}).status_code == 200

    review = f"{document}/cast/review"
    before = client.get(review).json()["lines"]
    assert [line["speaker"] for line in before] == ["Imani", "Rainer", None, "Harbour Captain"]
    assert before[2]["source"] == "unassigned"

    alias_update = client.put(f"{actors}/aliases", json={"name": "Rainer", "aliases": ["Harbour Captain"]})
    assert alias_update.status_code == 200
    after = client.get(review).json()["lines"]
    assert [line["speaker"] for line in after] == ["Imani", "Rainer", "Imani", "Rainer"]
    assert (after[2]["index"], after[2]["text"]) == (before[2]["index"], before[2]["text"])


def test_review_at_sentence_index_corrects_only_that_occurrence(client: TestClient) -> None:
    line = "Mira says, “Meet me at the dock.”"
    text = f"{line}\n\nRain taps the tin roof.\n\n{line}"
    route = f"/api/documents/{manuscript(client, text)}/cast/review"
    first, second = client.get(route).json()["lines"]
    assert first["text"] == second["text"]
    assert (first["index"], second["index"]) == (0, 2)
    scoped = client.get(route, params={"index": second["index"]}).json()
    assert (scoped["lines"], scoped["total"]) == ([second], 1)
    assert client.get(route, params={"index": 0}).json()["lines"] == [first]
    for index in (1, 99):
        result = client.get(route, params={"index": index}).json()
        assert (result["lines"], result["total"]) == ([], 0)
    assert client.get(route, params={"index": -1}).status_code == 422

    target = {key: second["quotes"][0][key] for key in ("start", "end", "text")}
    correction = f"{route}/{second['index']}"
    change = {"quote": target, "speaker": "Niko", "expectedSpeaker": None}
    assert client.put(correction, json=change).status_code == 204
    assert client.get(route, params={"index": 0}).json()["lines"] == [first]
    updated = client.get(route, params={"index": 2}).json()["lines"][0]
    assert updated["quotes"][0]["manualSpeaker"] == "Niko"
    assert client.put(correction, json={**change, "speaker": None, "expectedSpeaker": "Niko"}).status_code == 204
    assert client.get(route, params={"index": 2}).json()["lines"] == [second]


def test_conflicting_aliases_are_rejected_and_presets_preserve_existing_ones(
    client: TestClient, services: Services
) -> None:
    doc = manuscript(client, "“She has the jewel,” Alda says.")
    options = f"/api/documents/{doc}/characters/aliases"
    assert client.put(options, json={"name": "", "aliases": ["captain"]}).status_code == 422
    assert client.put(options, json={"name": "Alda", "aliases": ["-*"]}).status_code == 422
    assert (
        client.put(options, json={"name": "Alda", "aliases": ["Captain", "captain"]}).json()["error"]["code"]
        == "alias_duplicate"
    )
    assert (
        client.put(options, json={"name": "Alda", "aliases": ["alda"]}).json()["error"]["code"] == "alias_matches_name"
    )
    assert client.put(options, json={"name": "Alda", "aliases": ["Captain"]}).status_code == 200
    assert client.put(options, json={"name": "Mara", "aliases": ["CAPTAIN"]}).json()["error"]["code"] == "alias_in_use"

    source = manuscript(client, "“I will sail,” Mara says.")
    assert (
        client.put(
            f"/api/documents/{source}/characters/aliases", json={"name": "Mara", "aliases": ["Captain"]}
        ).status_code
        == 200
    )
    preset = client.post(f"/api/documents/{source}/cast-presets", json={"name": "Sea captains"}).json()
    assert client.post(f"/api/documents/{doc}/cast-presets/{preset['id']}/apply").status_code == 200
    assert services.styling.aliases(doc) == {"Captain": "Alda"}

    with services.db.connect() as conn:
        conn.executemany(
            "INSERT INTO character_aliases (document_id, alias_key, alias, name) VALUES (?, ?, ?, ?)",
            [(doc, f"title {i}", f"Title {i}", "Alda") for i in range(MAX_ALIASES - 1)],
        )
    full = client.put(options, json={"name": "Mara", "aliases": ["the duke"]})
    assert full.json()["error"]["code"] == "alias_limit"
    assert client.post(f"/api/documents/{doc}/cast-presets/{preset['id']}/apply").status_code == 200


def test_cast_correction_detects_changes_from_a_second_view(client: TestClient) -> None:
    doc = manuscript(client, "“All well,” Alda says.")
    route = f"/api/documents/{doc}/cast/review/0"
    assert client.put(route, json={"speaker": "Mara", "expectedSpeaker": None}).status_code == 204
    stale = client.put(route, json={"speaker": None, "expectedSpeaker": None})
    assert (stale.status_code, stale.json()["error"]["code"]) == (409, "speaker_changed")
    assert client.put(route, json={"speaker": "", "expectedSpeaker": "Mara"}).status_code == 204
    assert client.put(route, json={"speaker": None, "expectedSpeaker": ""}).status_code == 204
    assert client.get(f"/api/documents/{doc}/cast/review").json()["lines"][0]["speaker"] == "Alda"


def test_spelling_variants_cannot_assign_the_same_alias_to_two_characters(client: TestClient) -> None:
    first = manuscript(client, "“The cellar’s locked,” Captain D’Estaing says.")
    first_root = f"/api/documents/{first}"
    variants = ["Captain D'Estaing", "CAPTAIN D’ESTAING"]
    duplicate = client.put(f"{first_root}/characters/aliases", json={"name": "Alda", "aliases": variants})
    assert duplicate.status_code == 409 and duplicate.json()["error"]["code"] == "alias_duplicate"
    saved = client.put(f"{first_root}/characters/aliases", json={"name": "Alda", "aliases": variants[:1]})
    assert saved.status_code == 200
    claimed = client.put(f"{first_root}/characters/aliases", json={"name": "Mara", "aliases": variants[1:]})
    assert claimed.status_code == 409 and claimed.json()["error"]["code"] == "alias_in_use"

    other = manuscript(client, "“We sail,” Mara says.")
    other_root = f"/api/documents/{other}"
    response = client.put(f"{other_root}/characters/aliases", json={"name": "Mara", "aliases": variants[1:]})
    assert response.status_code == 200
    preset = client.post(f"{other_root}/cast-presets", json={"name": "Crew"}).json()
    applied = client.post(f"{first_root}/cast-presets/{preset['id']}/apply")
    assert applied.status_code == 200
    assert [(row["name"], row["aliases"]) for row in applied.json()] == [("Alda", variants[:1])]
    assert client.get(f"{first_root}/cast/review").json()["lines"][0]["speaker"] == "Alda"


def test_alias_changes_refresh_playback_only_for_affected_segments(client: TestClient) -> None:
    doc = manuscript(client, "Lanterns burn outside.\n\nThe harbor captain says, “Light the beacon.”")
    root = f"/api/documents/{doc}"
    assert client.put(f"{root}/characters", json={"name": "Alda", "voiceId": "chatterbox:alpha"}).status_code == 200
    index = client.get(f"{root}/cast/review").json()["lines"][0]["index"]
    assert index != 0

    def audio_url(index: int) -> str:
        response = client.get(f"{root}/segments/{index}/audio", params={"voice": "kokoro:alpha"})
        assert response.status_code == 200 and response.content.startswith(b"RIFF")
        return response.headers["X-Audio-Url"]

    original, untouched = audio_url(index), audio_url(0)
    aliases = f"{root}/characters/aliases"
    alias = {"name": "Alda", "aliases": ["the harbor captain"]}
    assert client.put(aliases, json=alias).status_code == 200
    assert audio_url(index) != original
    assert audio_url(0) == untouched
    assert client.put(aliases, json={**alias, "aliases": []}).status_code == 200
    assert audio_url(index) == original


@pytest.mark.parametrize("mode", ["playback", "mp3"])
def test_multiple_speakers_inside_one_sentence_reach_the_right_voice(
    client: TestClient, engines: dict[str, FakeEngine], monkeypatch: pytest.MonkeyPatch, mode: str
) -> None:
    doc = manuscript(client, "“No,” Ada says, and Mara replies, “Wait.”")
    root = f"/api/documents/{doc}"
    kokoro = engines["kokoro"]
    narrator = kokoro.voices()[0]
    mara = narrator.model_copy(update={"id": "kokoro:beta"})
    monkeypatch.setattr(kokoro, "voices", lambda: [narrator, mara])
    for name, voice in [("Ada", "chatterbox:alpha"), ("Mara", mara.id)]:
        assert client.put(f"{root}/characters", json={"name": name, "voiceId": voice}).status_code == 200
    review = client.get(f"{root}/cast/review").json()["lines"]
    assert len(review) == 1 and review[0]["detectedSpeakers"] == ["Ada", "Mara"]

    render_cast(client, doc, narrator.id, mode)

    assert [call[:2] for call in engines["chatterbox"].calls] == [("No,", "alpha")]
    assert [call[:2] for call in kokoro.calls] == [("Ada says, and Mara replies,", "alpha"), ("Wait.", "beta")]


def test_section_characters_use_cached_analysis_and_follow_text_and_cast_edits(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    manuscript = (
        "# South\n\n“Leave the lamp,” Alice says.\n\n“Stay by the gate,” Alice says.\n\n"
        "# North\n\n“Come to the harbour,” Bruno says."
    )
    uploaded = client.post("/api/documents/upload?filename=sections.md", content=manuscript.encode())
    assert uploaded.status_code == 201, uploaded.text
    doc = f"/api/documents/{uploaded.json()['id']}"
    south = doc + "/sections/0/characters"
    north = doc + "/sections/1/characters"
    sentences = services.styling._sentences
    analysed = []

    def track(document_id: str):
        analysed.append(document_id)
        return sentences(document_id)

    monkeypatch.setattr(services.styling, "_sentences", track)
    assert client.get(south).json() == [{"name": "Alice", "indexes": [1, 2], "voiceId": None}]
    assert client.get(north).json() == [{"name": "Bruno", "indexes": [4], "voiceId": None}]
    assert len(analysed) == 1
    assert client.get(doc + "/sections/9/characters").status_code == 404
    assert client.get("/api/documents/" + "0" * 32 + "/sections/0/characters").status_code == 404

    assigned = client.put(doc + "/characters", json={"name": "Alice", "voiceId": "chatterbox:alpha"})
    assert assigned.status_code == 200
    corrected = client.put(doc + "/cast/review/2", json={"speaker": "Bruno"})
    assert corrected.status_code == 204
    assert client.get(south).json() == [
        {"name": "Alice", "indexes": [1], "voiceId": "chatterbox:alpha"},
        {"name": "Bruno", "indexes": [2], "voiceId": None},
    ]
    assert len(analysed) == 1

    original = client.get(doc + "/sections/0").json()["segments"][1]
    edited = client.post(
        doc + "/edits",
        json={
            "sectionIndex": 0,
            "paragraphIndex": original["paragraphIndex"],
            "expectedVersion": 0,
            "text": "It grows dark. “Leave the lamp,” Dora says.",
        },
    )
    assert edited.status_code == 200, edited.text
    assert client.get(south).json() == [
        {"name": "Bruno", "indexes": [3], "voiceId": None},
        {"name": "Dora", "indexes": [2], "voiceId": None},
    ]
    assert client.get(north).json() == [{"name": "Bruno", "indexes": [5], "voiceId": None}]
    assert len(analysed) == 2


def test_section_cast_omits_a_quote_deliberately_set_to_the_dialogue_voice(client: TestClient) -> None:
    created = client.post("/api/documents/text", json={"title": "A quiet reply", "text": "“Wait here,” Amira says."})
    assert created.status_code == 201
    route = "/api/documents/" + created.json()["id"]
    assert client.get(route + "/sections/0/characters").json()[0]["name"] == "Amira"
    assert client.put(route + "/cast/review/0", json={"speaker": ""}).status_code == 204
    assert client.get(route + "/sections/0/characters").json() == []


def test_section_cast_handles_a_shortened_text_snapshot(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    created = client.post(
        "/api/documents/text",
        json={"title": "A changing passage", "text": "“Wait here,” Amira says. “This way now,” Bruno says."},
    )
    assert created.status_code == 201
    document_id = created.json()["id"]
    route = f"/api/documents/{document_id}/sections/0/characters"
    assert {row["name"] for row in client.get(route).json()} == {"Amira", "Bruno"}
    original = services.styling.lines

    def shortened(doc: str):
        return {idx: line for idx, line in original(doc).items() if idx == 0}

    # The chapter range was read before a concurrent edit shortened its analysis.
    monkeypatch.setattr(services.styling, "lines", shortened)
    assert client.get(route).json() == [{"name": "Amira", "indexes": [0], "voiceId": None}]
