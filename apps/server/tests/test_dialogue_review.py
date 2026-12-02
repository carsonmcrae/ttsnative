# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify expanded dialogue attribution, literal custom tags, and persistent cast corrections.
Scope: Rendering decisions and the settings and review API from a previously imported document.
Does NOT belong: Voice choice, the audiobook assembly, or synthetic audio quality.
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from ltts.container import Services
from ltts.documents.delivery import LIVELY, QUESTION, Sentence, analyse
from ltts.documents.segmenter import split_sentences
from ltts.preferences import PreferenceStore

DOCUMENT = "Élodie De La Rose glints softly, “Still here.”\n\nNicole retorts, “Keep going.”"


def imported(client: TestClient, text: str) -> str:
    response = client.post("/api/documents/text", json={"text": text, "title": "Manuscript"})
    assert response.status_code == 201
    return str(response.json()["id"])


def test_common_tags_with_long_names_interruption_and_pronouns() -> None:
    lines = analyse(
        [
            Sentence(0, 0, "paragraph", "“I knew,” Élodie De La Rose retorts, “you would say that.”"),
            Sentence(1, 1, "paragraph", "“Read the letter,” he thunders."),
            Sentence(2, 2, "paragraph", "“What happened,” Nicole probes."),
        ]
    )
    assert lines[0].speaker == "Élodie De La Rose"
    assert [(part.text, part.quoted) for part in lines[0].parts] == [
        ("I knew,", True),
        ("Élodie De La Rose retorts,", False),
        ("you would say that.", True),
    ]
    assert (lines[1].speaker, lines[1].style) == (None, LIVELY)
    assert (lines[2].speaker, lines[2].style) == ("Nicole", QUESTION)


def test_standalone_action_binds_the_quote_and_uncertain_cues_stay_suggestions() -> None:
    sentence_groups = [
        "Nicole lowers her gaze. “I am listening!”",
        "“Wait,” Marcus nodded.",
        "Nicole lowered her gaze. “I am listening,” Marcus nodded.",
        "“Where are you?”",
        "Nicole closed the door. “Why?” she asks.",
    ]
    sentences = []
    for paragraph, group in enumerate(sentence_groups):
        for text in split_sentences(group):
            sentences.append(Sentence(len(sentences), paragraph, "paragraph", text))
    quotes = [line for line in analyse(sentences).values() if line.dialogue]
    assert [(line.speaker, line.suggestion) for line in quotes] == [
        ("Nicole", None),
        (None, "Marcus"),
        (None, None),
        (None, None),
        (None, "Nicole"),
    ]


def test_dialogue_tags_update_imported_documents_and_survive_restart(client: TestClient, services: Services) -> None:
    doc = imported(client, DOCUMENT)
    base = f"/api/documents/{doc}"
    original = client.get(f"{base}/styles").json()["revision"]
    assert client.get("/api/preferences/dialogue").json() == {"tags": []}
    assert (
        client.get(f"{base}/cast/review?unassigned=true").json()["lines"][0]["suggestedSpeaker"] == "Élodie De La Rose"
    )

    route = "/api/preferences/dialogue"
    assert client.put(route, json={"tags": ["[*]"]}).status_code == 422
    assert client.put(route, json={"tags": ["one two three four"]}).status_code == 422
    saved = client.put(route, json={"tags": [" Glints  Softly ", "glints softly", "glinted softly"]})
    assert saved.json() == {"tags": ["glinted softly", "glints softly"]}
    assert PreferenceStore(services.db).dialogue_words() == ("glinted softly", "glints softly")
    assert client.get(f"{base}/cast/review?unassigned=true").json()["lines"] == []
    assert client.get(f"{base}/cast/review").json()["lines"][0]["speaker"] == "Élodie De La Rose"
    assert client.get(f"{base}/styles").json()["revision"] != original
    assert client.put(route, json={"tags": []}).json() == {"tags": []}
    assert client.get(f"{base}/styles").json()["revision"] == original
    assert client.get(f"{base}/cast/review?unassigned=true").json()["total"] == 1


def test_dialogue_tag_row_changes_validate_and_keep_the_saved_list_on_conflict(
    client: TestClient, services: Services
) -> None:
    route = "/api/preferences/dialogue"
    tags = [f"said {chr(97 + i // 26)}{chr(97 + i % 26)}" for i in range(64)]
    assert client.put(route, json={"tags": tags}).json() == {"tags": tags}

    for body in ({"action": "add", "tags": []}, {"action": "add", "tags": ["[*]"]}):
        assert client.patch(route, json=body).status_code == 422
    too_many = client.patch(route, json={"action": "add", "tags": ["glints softly"]})
    assert (too_many.status_code, too_many.json()["error"]["code"]) == (409, "dialogue_tag_limit")
    missing = client.patch(route, json={"action": "replace", "tag": "forgotten", "tags": ["glints softly"]})
    assert (missing.status_code, missing.json()["error"]["code"]) == (409, "dialogue_tag_missing")
    assert client.get(route).json() == {"tags": tags}
    assert PreferenceStore(services.db).dialogue_words() == tuple(tags)


def test_review_corrections_override_then_restore_the_included_cast(client: TestClient, services: Services) -> None:
    text = "“Let's go,” said Nicole.\n\nThe door closed."
    doc = imported(client, text)
    base = f"/api/documents/{doc}"
    api = f"{base}/cast/review"
    services.styling.annotate(doc, 0, "speaker", "Marcus")
    for name, voice in [("Marcus", "kokoro:alpha"), ("Nicole", "chatterbox:alpha")]:
        assert client.put(f"{base}/characters", json={"name": name, "voiceId": voice}).status_code == 200
    listed = client.get(api).json()["lines"][0]
    assert (listed["speaker"], listed["source"]) == ("Marcus", "preset")
    assert client.put(f"{api}/1", json={"speaker": "Nicole"}).status_code == 400
    assert client.put(f"{api}/99", json={"speaker": "Nicole"}).status_code == 409
    assert client.put(f"{api}/0", json={"speaker": "  Nicole   "}).status_code == 204
    edited = client.get(api).json()["lines"][0]
    assert (edited["speaker"], edited["source"]) == ("Nicole", "manual")
    segment, _ = services.document_repo.segment(doc, 0)
    plan = services.synthesis.plan_segment(doc, 0, segment, "kokoro:alpha")
    assert [part.voice_id for part in plan.parts] == ["chatterbox:alpha", "kokoro:alpha"]
    assert client.put(f"{api}/0", json={"speaker": ""}).status_code == 204
    assert client.get(f"{api}?unassigned=true").json()["total"] == 0
    assert client.get(api).json()["lines"][0]["speaker"] is None
    assert client.put(f"{api}/0", json={"speaker": None}).status_code == 204
    assert client.get(api).json()["lines"][0]["speaker"] == "Marcus"
    cast = client.get(f"{base}/characters").json()
    assert {row["name"]: row["lines"] for row in cast} == {"Marcus": 1, "Nicole": 0}
