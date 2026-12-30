# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify choosing the exact sounds of a word, from typing IPA to what each kind of voice is given.

Scope: Reading IPA as people write it and refusing what isn't IPA; the parts of a word and the spellings
offered for voices that read letters; rules saved with sounds, changed by an older app version, exported and
imported; previews; and the same rule reaching a built-in voice as sounds and a cloned voice as a spelling.
Does NOT belong: How sounds sit inside a sentence's phonemes (test_exact_sounds.py).
"""

from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from conftest import FakeEngine
from ltts.container import Services
from ltts.db import MIGRATIONS, Database
from ltts.engines.exact_sounds import annotate
from ltts.errors import AppError
from ltts.lan.policy import refused_remotely
from ltts.pronunciation.sounds import as_dictionary, parts, read_ipa
from ltts.pronunciation.spelling import spellings
from ltts.pronunciation.store import PronunciationStore
from ltts.recovery_portable import DATABASE

URL = "/api/pronunciations"
DICTIONARY = "/api/pronunciation-dictionary"
VOICE = "kokoro:alpha"
DHOV = {"word": "DHOV", "sayAs": "doave", "ipa": "/ˈdəʊv/"}


@pytest.mark.parametrize(
    "typed,read",
    [
        ("/doʊv/", "doʊv"),
        (" [ˈdəʊv] ", "ˈdəʊv"),
        ("'gɑ:.dən", "ˈɡɑːdən"),  # a keyboard's own characters for stress and length
        ("ˈt͡ʃɜːrt͡ʃ", "ˈtʃɜːtʃ"),
        ("ʤɝ", "dʒɜː"),
        ("ˈbʌtər", "ˈbʌtɚ"),
        ("ˈmʌri", "ˈmʌri"),
        ("ˈbʌtn̩", "ˈbʌtən"),
        ("ˈfaˈsad  bɔ̃", "ˈfaˈsad bɔ̃"),
        ("iç", "iç"),
        ("zʉ", "zu"),  # the nearest vowel the voices have
    ],
)
def test_reads_ipa_as_dictionaries_and_people_write_it(typed: str, read: str) -> None:
    assert read_ipa(typed) == read


@pytest.mark.parametrize(
    "typed,named", [("DHOV", "“D”"), ("d(o)v", "“(”"), ("//", "“/”"), ("ˈː", "such as"), (" ", "such")]
)
def test_refuses_what_is_not_ipa(typed: str, named: str) -> None:
    with pytest.raises(AppError, match=".*" + named.replace("(", r"\(")) as refused:
        read_ipa(typed)
    assert refused.value.code == "unknown_sound"


@pytest.mark.parametrize(
    "ipa,offered",
    [
        ("doʊv", ("doave", "doev", "dohv", "doav")),
        ("ʃɪˈvɔːn", ("shivawn", "shivaun", "shih-VAWN")),
        ("ˈnjoʊkiː", ("NYOH-kee",)),  # no single word reads back correctly, so it is written out by syllable
        ("ˈaɪzəˌmæt", ("izomat", "eyezamat", "eyezomat", "EYE-zuh-mat")),
        ("ˈdɑktɚ doʊv", ("dokter doave",)),
        ("ˈɹaɪs", ("rice", "ryce", "righs")),
        ("kwɛst", ("quest",)),
        ("pst", ("pst",)),
        ("zɑ̃", ()),  # a nasal vowel has no English spelling
        ("ʔ", ()),
    ],
)
def test_offers_spellings_that_read_back_as_the_sounds(ipa: str, offered: tuple[str, ...]) -> None:
    assert spellings(ipa)[: len(offered)] == offered and bool(spellings(ipa)) == bool(offered)


def test_a_word_is_taken_apart_and_put_back() -> None:
    word = parts("ˈdɑktɚ ʃɪˌvoʊn")
    assert "".join(part.stress + part.ipa for part in word) == "dˈɑːktɚ ʃɪvˌoʊn"
    assert [part.spelling for part in word] == ["d", "ah", "kt", "er", " ", "sh", "i", "v", "oh", "n"]


@pytest.mark.parametrize(
    "ipa,written",
    [
        ("dˈoʊv", "doʊv"),
        ("hɚmˈaɪəni", "hɚˈmaɪəniː"),
        ("ʃɪvˈɔːn", "ʃɪˈvɔːn"),
        ("ˈaɪzəmˌæt", "ˈaɪzəˌmæt"),
        ("mˈaʊntən ɹˈoʊd", "ˈmaʊntən ˈɹoʊd"),
        ("ˈaɪŋˈaɪ", "ˈaɪŋˈaɪ"),  # "ng" never starts a syllable
        ("pst", "pst"),
    ],
)
def test_stress_is_shown_where_a_dictionary_writes_it(ipa: str, written: str) -> None:
    assert as_dictionary(parts(ipa)) == written


def test_the_sounds_of_a_spelling_are_a_place_to_start(client: TestClient) -> None:
    dove = client.post(f"{URL}/sounds", json={"text": "dove"}).json()
    assert dove["ipa"] == "dʌv"  # the bird: the vowel can now be changed
    assert dove["parts"][1] == {"ipa": "ʌ", "vowel": True, "spelling": "uh", "stress": "ˈ"}
    assert {"ipa": "oʊ", "spelling": "oh", "example": "go"} in dove["vowels"]
    typed = client.post(f"{URL}/sounds", json={"text": "/doʊv/"}).json()
    assert typed["ipa"] == "doʊv" and typed["spellings"][0] == "doave"
    assert client.post(f"{URL}/sounds", json={"text": "x", "ipa": "doʊv"}).json() == typed
    refused = client.post(f"{URL}/sounds", json={"ipa": "DHOV"})
    assert refused.status_code == 400 and "“D” isn't a sound" in refused.json()["error"]["message"]
    assert not refused_remotely("POST", f"{URL}/sounds")  # a paired phone can choose sounds as well


def save(client: TestClient, body: dict[str, Any], rule_id: str = "") -> dict[str, Any]:
    response = client.put(f"{URL}/{rule_id}", json=body) if rule_id else client.post(URL, json=body)
    assert response.status_code in (200, 201), response.text
    saved: dict[str, Any] = response.json()
    return saved


def test_each_kind_of_voice_is_given_what_it_can_read(
    client: TestClient, services: Services, engines: dict[str, FakeEngine]
) -> None:
    engines["kokoro"].exact_sounds = True
    save(client, DHOV)
    text = "Then DHOV’s brother met Dr. Dhov."
    follows = services.synthesis.job(VOICE, text, "sentence", 1).pieces[0]
    sounds = annotate("doave", "ˈdəʊv", capital=True)
    assert follows.spoken == f"Then {sounds}'s brother met Doctor {sounds}."
    spelled = services.pronunciations.apply(text, None)
    assert spelled == "Then doave’s brother met Dr. doave."
    assert services.pronunciations.apply(sounds, None, True) == "Doaveˈdəʊv"  # only a rule can choose sounds


def test_sounds_last_until_the_spelling_changes(client: TestClient, services: Services) -> None:
    rule = save(client, DHOV)
    assert rule["ipa"] == "ˈdəʊv"
    plain = {"word": "Dhov", "sayAs": "doave"}
    assert save(client, plain, rule["id"])["ipa"] == "ˈdəʊv"  # a client that doesn't know about sounds keeps them
    assert save(client, {**plain, "sayAs": "duv"}, rule["id"])["ipa"] is None
    assert save(client, {**plain, "ipa": "doʊv"}, rule["id"])["ipa"] == "doʊv"
    assert save(client, {**plain, "ipa": None}, rule["id"])["ipa"] is None
    # IPA typed as the respelling becomes the sounds, with a spelling for the voices that need one.
    typed = save(client, {**plain, "sayAs": "/doʊv/"}, rule["id"])
    assert (typed["ipa"], typed["sayAs"]) == ("doʊv", "doave")
    assert save(client, {"word": "Zan", "sayAs": "/zɑ̃/"})["sayAs"] == "Zan"
    assert client.post(URL, json={"word": "x", "sayAs": "y", "ipa": "DHOV"}).json()["error"]["code"] == "unknown_sound"

    # 2.10.0 and earlier know nothing of the sounds: they still open the library, and a spelling changed there wins.
    with sqlite3.connect(services.db.path) as older:
        assert older.execute("PRAGMA user_version").fetchone()[0] == len(MIGRATIONS) == 28
        older.execute("UPDATE pronunciations SET say_as = 'dohv' WHERE id = ?", (rule["id"],))
    changed = next(found for found in client.get(URL).json() if found["id"] == rule["id"])
    assert (changed["sayAs"], changed["ipa"]) == ("dohv", None)
    assert client.delete(f"{URL}/{rule['id']}").status_code == 204
    with sqlite3.connect(services.db.path) as conn:
        assert conn.execute("SELECT COUNT(*) FROM pronunciation_sounds").fetchone()[0] == 1  # only "Zan" is left


@pytest.mark.parametrize("scope", ["essential", "complete"])
def test_sounds_return_with_a_backup(client: TestClient, scope: str) -> None:
    rule = save(client, DHOV)
    backup = client.post("/api/recovery/archives", json={"scope": scope}).json()
    assert client.delete(f"{URL}/{rule['id']}").status_code == 204
    restored = client.post(f"/api/recovery/archives/{backup['id']}/restore-copy")
    assert restored.status_code == 201, restored.text
    store = PronunciationStore(Database(Path(restored.json()["directory"]) / DATABASE))
    assert [(found.say_as, found.ipa) for found in store.list_all()] == [("doave", "ˈdəʊv")]


def test_a_dictionary_with_sounds_is_a_newer_format(client: TestClient) -> None:
    rule = save(client, {"word": "quinoa", "sayAs": "KEEN-wah"})
    assert client.get(DICTIONARY).json()["version"] == 1  # earlier versions can still import it
    save(client, DHOV)
    exported = client.get(DICTIONARY).json()
    assert exported["version"] == 2
    assert exported["rules"][0] == {"word": "DHOV", "sayAs": "doave", "matchCase": False, "ipa": "ˈdəʊv"}
    assert "ipa" not in exported["rules"][1]
    for saved in client.get(URL).json():
        assert client.delete(f"{URL}/{saved['id']}").status_code == 204
    assert client.post(f"{DICTIONARY}/import", json=exported).json() == {"added": 2, "skipped": 0}
    assert {found["word"]: found["ipa"] for found in client.get(URL).json()} == {"DHOV": "ˈdəʊv", "quinoa": None}
    broken = {**exported, "rules": [{"word": "new", "sayAs": "new", "ipa": "NEW"}]}
    assert client.post(f"{DICTIONARY}/import", json=broken).json()["error"]["code"] == "unknown_sound"
    assert rule["word"] == "quinoa" and len(client.get(URL).json()) == 2


def test_exact_sounds_are_heard_in_a_voice_that_follows_them(
    client: TestClient, engines: dict[str, FakeEngine]
) -> None:
    body = {"voiceId": VOICE, "text": "DHOV", "ipa": "/doʊv/"}
    refused = client.post("/api/pronunciation-preview", json=body)
    assert refused.status_code == 409 and refused.json()["error"]["code"] == "spelling_voice"


def test_exact_sounds_reach_the_voice(client: TestClient, services: Services, engines: dict[str, FakeEngine]) -> None:
    engines["kokoro"].exact_sounds = True
    body = {"voiceId": VOICE, "text": "DHOV", "ipa": "/doʊv/"}
    assert client.post("/api/pronunciation-preview", json=body).status_code == 200
    assert engines["kokoro"].calls[-1][0] == annotate("DHOV", "doʊv")
    assert services.synthesis.follows_sounds(VOICE)
