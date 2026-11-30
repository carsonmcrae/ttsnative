# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify the portable library-wide pronunciation dictionary.

Scope: Scope privacy, conflict handling, format validation and atomic writes.
Does NOT belong: The browser file picker or per-document pronunciation playback.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from ltts.container import Services
from ltts.errors import ConflictError
from ltts.lan.policy import refused_remotely
from ltts.pronunciation import store
from ltts.pronunciation.store import PronunciationDictionary, PronunciationRule

URL = "/api/pronunciation-dictionary"
FORMAT = "ttsnative-pronunciation-dictionary"


def _dictionary(*rules: PronunciationRule) -> PronunciationDictionary:
    return PronunciationDictionary(format=FORMAT, version=1, rules=list(rules))


def test_round_trip_is_library_wide_and_missing_rules_are_added_without_replacing(
    client: TestClient, services: Services
) -> None:
    doc = client.post("/api/documents/text", json={"text": "Siofra took a seat."}).json()["id"]
    owned = {"word": "Siofra", "sayAs": "SHEE-frah", "documentId": doc}
    assert client.post("/api/pronunciations", json=owned).status_code == 201
    local = {"word": "Éire", "sayAs": "AIR-uh", "matchCase": False}
    assert client.post("/api/pronunciations", json=local).status_code == 201
    initial = client.get(URL)
    assert initial.headers["Content-Disposition"].endswith('"TTSNative-pronunciation-dictionary.json"')
    assert initial.json() == {"format": FORMAT, "version": 1, "rules": [local]}
    assert services.pronunciations.apply("Siofra ate gnocchi.", doc) == "shee-frah ate gnocchi."

    incoming = [
        {"word": "ÉIRE", "sayAs": "cannot replace", "matchCase": True},
        {"word": " gnocchi ", "sayAs": "NYOH-kee"},
        {"word": "GNOCCHI", "sayAs": "cannot replace"},
        {"word": "US", "sayAs": "you ess", "matchCase": True},
        {"word": "us", "sayAs": "uss", "matchCase": True},
    ]
    body = {"format": FORMAT, "version": 1, "rules": incoming}
    assert client.post(URL + "/import", json=body).json() == {"added": 3, "skipped": 2}
    assert services.pronunciations.apply("Siofra ate gnocchi.", doc) == "shee-frah ate nyoh-kee."
    exported = client.get(URL).json()
    assert [item["word"] for item in exported["rules"]] == ["gnocchi", "US", "us", "Éire"]
    assert exported["rules"][-1] == local
    assert client.post(URL + "/import", json=exported).json() == {"added": 0, "skipped": 4}


def test_clear_requires_current_snapshot_and_keeps_document_rules(client: TestClient, services: Services) -> None:
    doc = client.post("/api/documents/text", json={"text": "Gnocchi and quinoa."}).json()["id"]
    one = client.post("/api/pronunciations", json={"word": "gnocchi", "sayAs": "NYOH-kee"}).json()["id"]
    local = {"word": "quinoa", "sayAs": "KEEN-wah", "documentId": doc}
    assert client.post("/api/pronunciations", json=local).status_code == 201
    two = client.post("/api/pronunciations", json={"word": "and", "sayAs": "plus"}).json()["id"]
    assert services.pronunciations.apply("gnocchi and quinoa.", doc) == "nyoh-kee plus keen-wah."
    clear = URL + "/clear"
    stale = client.post(clear, json={"expectedRuleIds": [one]})
    assert stale.status_code == 409
    assert stale.json()["error"]["code"] == "pronunciation_dictionary_changed"
    assert client.post(clear, json={"expectedRuleIds": [two, one]}).status_code == 204
    assert services.pronunciations.apply("gnocchi and quinoa.", doc) == "gnocchi and keen-wah."
    assert client.get(URL).json()["rules"] == []
    assert {rule["documentId"] for rule in client.get("/api/pronunciations").json()} == {doc}


@pytest.mark.parametrize(
    "bad",
    [
        {"version": 2},
        {"format": "unrelated"},
        {"extra": True},
        {"rules": [{"word": "doc only", "sayAs": "word", "documentId": "0" * 32}]},
        {"rules": [{"word": " ", "sayAs": "word"}]},
        {"rules": [{"word": "a", "sayAs": "b"}] * 501},
    ],
)
def test_import_refuses_bad_schema_before_mutating(client: TestClient, bad: dict[str, object]) -> None:
    body = {"format": FORMAT, "version": 1, "rules": [], **bad}
    assert client.post(URL + "/import", json=body).status_code == 422
    assert client.get(URL).json()["rules"] == []


def test_import_checks_capacity_atomically_across_workers(services: Services, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(store, "MAX_RULES", 2)
    dictionary = services.pronunciations

    def attempt(word: str) -> str:
        body = _dictionary(
            PronunciationRule(word="common", say_as="related"),
            PronunciationRule(word=word, say_as="unique"),
        )
        try:
            assert dictionary.import_dictionary(body).added == 2
            return word
        except ConflictError as error:
            assert error.code == "pronunciation_limit"
            return ""

    with ThreadPoolExecutor(max_workers=2) as pool:
        winner = [word for word in pool.map(attempt, ["first", "second"]) if word]
    assert len(winner) == 1
    assert {rule.word for rule in dictionary.list_all()} == {"common", winner[0]}


def test_portable_dictionary_is_denied_on_a_paired_device() -> None:
    assert refused_remotely("GET", URL)
    assert refused_remotely("POST", URL + "/import")
    assert refused_remotely("POST", URL + "/clear")
