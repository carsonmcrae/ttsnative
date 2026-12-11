# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Real-inference tests — no fakes — for the default and optional voice engines.

Scope: Uses the installed models (``data/models`` and ``data/engines``) with a temporary library:
uploads a PDF, synthesises its first sentences with Kokoro and checks the result is real speech
(duration, loudness, not silence); synthesises with every English Kokoro voice family; and, when the
optional Piper pack is installed, previews both voices at different paces and exports an MP3.
When Chatterbox is installed, clones a synthetic reference voice and checks that the
clone is closer to the reference speaker than an unrelated voice is, and builds a studio voice from
several takes: a saved voice reproduces identical audio with the same seed and resembles the speaker,
and runs a whole studio session over HTTP (takes, build job, finish, speaking with the new voice).
Run with ``npm run test:inference``. Skips cleanly when models are not installed.
Does NOT belong: Fast unit tests (they use FakeEngine).
"""

from __future__ import annotations

import io
import json
import time
from collections.abc import Iterator
from pathlib import Path
from typing import cast

import numpy as np
import pytest
import soundfile as sf
from fastapi.testclient import TestClient
from httpx import Response

from builders import make_pdf
from conftest import wait_job
from ltts.app import create_app
from ltts.config import REPO_ROOT, Settings
from ltts.container import Services, build_services
from ltts.engines.base import Audition, SpeakerIdentity
from ltts.engines.chatterbox import ChatterboxEngine
from ltts.engines.kokoro import KokoroEngine

pytestmark = pytest.mark.inference

MODELS = REPO_ROOT / "data" / "models"
ENGINES = REPO_ROOT / "data" / "engines"


@pytest.fixture(scope="module")
def real(tmp_path_factory: pytest.TempPathFactory) -> Iterator[TestClient]:
    if not (MODELS / "kokoro-v1.0" / ".installed.json").is_file():
        pytest.skip("Kokoro model not installed (run `npm run setup`)")
    settings = Settings(
        env="test",
        data_dir=tmp_path_factory.mktemp("data"),
        models_dir=MODELS,
        engines_dir=ENGINES,
        warm_up_engines=False,
        extra_allowed_hosts=["testserver"],
        min_studio_speech_s=10,
    )
    app = create_app(settings, services=build_services(settings, isolate_extraction=True))
    with TestClient(app, headers={"X-LTTS-Client": "web"}) as client:
        yield client


def decode(response) -> tuple[np.ndarray, int]:  # type: ignore[no-untyped-def]
    assert response.status_code == 200, response.text
    data, rate = sf.read(io.BytesIO(response.content), dtype="float32")
    return data, rate


def wav_export(real: TestClient, document: str, voice: str) -> Response:
    started = real.post("/api/exports", json={"documentId": document, "voiceId": voice, "format": "wav"})
    assert started.status_code == 202, started.text
    job = wait_job(real, started.json()["id"], stall_s=60)
    assert job["status"] == "succeeded", job
    return real.get(f"/api/exports/{job['id']}/download")


def assert_speech(samples: np.ndarray, rate: int, min_s: float = 0.5) -> None:
    duration = len(samples) / rate
    rms = float(np.sqrt(np.mean(samples**2)))
    voiced = float(np.mean(np.abs(samples) > 0.02))
    assert duration > min_s, duration
    assert rms > 0.01, rms  # not silence
    assert voiced > 0.2, voiced  # a good share of the clip carries signal


def test_simple_tts_paragraph_and_saved_wav_have_real_kokoro_audio(real: TestClient) -> None:
    text = (
        "The volunteers came back to the community garden after lunch to water the seedlings "
        "and check the new signs beside the paths. A few neighbors stopped by to ask what they "
        "could plant in the shade, so we showed them the beds near the wall. By the end of the "
        "afternoon, everyone had somewhere to sit and a list of jobs for next weekend."
    )
    voice = "kokoro:af_heart"
    before = real.get("/api/documents").json()
    audio, rate = decode(real.post(f"/api/voices/{voice}/preview", json={"text": text}))
    assert_speech(audio, rate, min_s=8)
    assert real.get("/api/documents").json() == before
    with TestClient(real.app, client=("127.0.0.1", 50000), headers={"X-LTTS-Client": "web"}) as host:
        selected = text[text.index("A few neighbors") :]
        response = host.post("/api/simple-tts/export", params={"voiceId": voice}, json={"text": selected})
        assert response.status_code == 202, response.text
        job = wait_job(host, response.json()["id"], stall_s=60)
        assert job["status"] == "succeeded", job
        assert job["payload"]["voiceId"] == voice
        doc = job["payload"]["documentId"]
        section = host.get(f"/api/documents/{doc}/sections/0").json()
        assert " ".join(seg["text"] for seg in section["segments"]) == selected
        saved, sample_rate = decode(host.get(f"/api/exports/{job['id']}/download"))
        assert_speech(saved, sample_rate, min_s=4)


def test_pdf_to_real_kokoro_narration(real: TestClient) -> None:
    pdf = make_pdf([["The lighthouse keeper climbed the stairs.", "He counted every step on the way up."]])
    doc = real.post("/api/documents/upload", params={"filename": "keeper.pdf"}, content=pdf).json()
    assert doc["segmentCount"] == 2
    started = time.perf_counter()
    path = f"/api/documents/{doc['id']}/segments/0/audio"
    params = {"voice": "kokoro:af_heart"}
    response = real.get(path, params=params)
    first, rate = decode(response)
    cold = time.perf_counter() - started
    assert rate == 24_000
    assert_speech(first, rate)
    words = json.loads(response.headers["X-Word-Timings"])
    assert len(words) == 6
    assert all(0 <= start < end <= (len(first) / rate * 1000) + 1 for start, end in words)
    started = time.perf_counter()
    cached_response = real.get(path, params=params)
    decode(cached_response)
    cached = time.perf_counter() - started
    assert cached_response.headers["X-Word-Timings"] == response.headers["X-Word-Timings"]
    second, _ = decode(real.get(f"/api/documents/{doc['id']}/segments/1/audio", params={"voice": "kokoro:af_heart"}))
    assert_speech(second, rate)
    print(f"\nkokoro: first segment {cold:.2f}s (includes model load), cached {cached * 1000:.0f}ms")
    assert cached < cold


@pytest.mark.parametrize("voice", ["kokoro:af_heart", "kokoro:am_michael", "kokoro:bf_emma", "kokoro:bm_george"])
def test_kokoro_voices_and_pace(real: TestClient, voice: str) -> None:
    text = {"text": "Good evening. This is a short test of the narration voice."}
    normal, rate = decode(real.post(f"/api/voices/{voice}/preview", json={**text, "pace": 1.0}))
    fast, _ = decode(real.post(f"/api/voices/{voice}/preview", json={**text, "pace": 1.5}))
    assert_speech(normal, rate, min_s=1.5)
    assert len(fast) < len(normal) * 0.85  # native pace control really speeds up speech


@pytest.mark.parametrize(("voice", "language"), [("kokoro:af_heart", "en-us"), ("kokoro:bm_george", "en-gb")])
def test_kokoro_questions_keep_punctuation_in_playback_and_export(real: TestClient, voice: str, language: str) -> None:
    source = (
        "«Is that your **book**？» She turned away.\n\n“Is that your books?”\n\n"
        "“Is that Jess’s *book*⁉”\n\n“Is that Jess’s book!?”\n\n“Was that my book‽”\n\n"
        "“Listen carefully and leave your book here with the other book!”"
    )
    added = real.post("/api/documents/upload", params={"filename": "questions.md"}, content=source.encode("utf-8"))
    assert added.status_code == 201, added.text
    doc = added.json()
    assert doc["segmentCount"] == 7
    services = cast(Services, real.app.state.services)  # type: ignore[attr-defined]
    engine = cast(KokoroEngine, services.engines.get("kokoro"))
    tokenizer = engine._ensure_loaded().tokenizer
    cases = [(0, "«Is that your book？»", 'bˈʊk?"'), (2, "“Is that your books?”", 'bˈʊks?"'),
             (3, "“Is that Jess’s book⁉”", 'bˈʊk!?"'), (4, "“Is that Jess’s book!?”", 'bˈʊk!?"'),
             (5, "“Was that my book‽”", 'bˈʊk?!"'),
             (6, "“Listen carefully and leave your book here with the other book!”", 'bˈʊk!"')]  # fmt: skip
    for index, expected, ending in cases:
        written, boundary = services.document_repo.segment(doc["id"], index)
        assert written == expected
        plan = services.synthesis.plan_segment(doc["id"], index, written, voice)
        (piece,) = services.synthesis.job(plan, written, boundary, 1.0).pieces
        assert tokenizer.phonemize(piece.spoken, lang=language).endswith(ending)

    exported, _ = decode(wav_export(real, doc["id"], voice))
    clips = []
    for index in range(doc["segmentCount"]):
        clip, rate = decode(real.get(f"/api/documents/{doc['id']}/segments/{index}/audio", params={"voice": voice}))
        assert_speech(clip, rate)
        clips.append(clip)
    np.testing.assert_array_equal(exported, np.concatenate(clips))
    np.testing.assert_array_equal(clips[3], clips[4])  # written ⁉ and ASCII !? produce the same audio


def test_kokoro_ignored_text_matches_playback_and_export(real: TestClient, tmp_path: Path) -> None:
    voice = "kokoro:bm_george"
    ignored = "[page 12]"
    written = f"“She found (({ignored})) the missing letter?”"
    source = real.post("/api/documents/text", json={"text": written})
    assert source.status_code == 201, source.text
    document = source.json()["id"]
    base = f"/api/documents/{document}"
    path = base + "/segments/0/audio"
    params = {"voice": voice}
    original = real.get(path, params=params)
    before, rate = decode(original)
    assert_speech(before, rate)
    services = cast(Services, real.app.state.services)  # type: ignore[attr-defined]
    engine = cast(KokoroEngine, services.engines.get("kokoro"))
    tokenizer = engine._ensure_loaded().tokenizer
    _, boundary = services.document_repo.segment(document, 0)
    plan = services.synthesis.plan_segment(document, 0, written, voice)
    before_text = services.synthesis.job(plan, written, boundary, 1.0).pieces[0].spoken

    annotation = base + "/ignored-text"
    revision = real.get(annotation, params={"sectionIndex": 0}).json()["revision"]
    start = written.index(ignored)
    updated = real.put(
        annotation,
        json={
            "ranges": [{"index": 0, "start": start, "end": start + len(ignored), "expectedText": written}],
            "sectionIndex": 0,
            "ignored": True,
            "expectedRevision": revision,
        },
    )
    assert updated.status_code == 200, updated.text

    filtered = real.get(path, params=params)
    after, rate = decode(filtered)
    assert_speech(after, rate)
    assert original.headers["X-Audio-Url"] != filtered.headers["X-Audio-Url"] and len(after) < len(before)
    assert services.document_repo.segment(document, 0)[0] == written
    plan = services.synthesis.plan_segment(document, 0, written, voice)
    after_text = services.synthesis.job(plan, written, boundary, 1.0).pieces[0].spoken
    assert after_text == '"She found the missing letter?"'
    before_phones = tokenizer.phonemize(before_text, lang="en-gb")
    after_phones = tokenizer.phonemize(after_text, lang="en-gb")
    assert "eɪdʒ" in before_phones and "eɪdʒ" not in after_phones
    assert after_phones.endswith('?"')

    exported = wav_export(real, document, voice)
    np.testing.assert_array_equal(decode(exported)[0], after)

    (tmp_path / "before-george.wav").write_bytes(original.content)
    (tmp_path / "after-george.wav").write_bytes(filtered.content)
    (tmp_path / "export-george.wav").write_bytes(exported.content)
    (tmp_path / "manifest.json").write_text(
        json.dumps(
            {
                "voice": voice,
                "displayed": written,
                "excluded": ignored,
                "before": {"speech": before_text, "phonemes": before_phones},
                "after": {"speech": after_text, "phonemes": after_phones},
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )


@pytest.fixture
def piper(real: TestClient) -> TestClient:
    if not (MODELS / "piper-librivox-en-us" / ".installed.json").is_file():
        pytest.skip("Optional Piper LibriVox voice pack not installed")
    return real


@pytest.mark.parametrize("voice", ["kokoro:bm_george", "kokoro:af_heart"])
def test_legacy_gain_preserves_playback_preview_and_export(real: TestClient, voice: str) -> None:
    added = real.post(
        "/api/documents/upload",
        params={"filename": "Formatting.md"},
        content=b"She **never** said she wanted to leave.\n\nAre you sure the *other* door was open?",
    )
    assert added.status_code == 201, added.text
    document = added.json()["id"]
    base = f"/api/documents/{document}"
    rules = [
        {"trigger": "bold", "enabled": True, "value": 1, "emphasis": "moderate"},
        {"trigger": "italic", "enabled": True, "value": 1, "emphasis": "subtle"},
    ]
    segments = [base + f"/segments/{index}/audio" for index in range(2)]
    ordinary = [real.get(path, params={"voice": voice}) for path in segments]
    rule_url = base + "/narration-rules"
    revision = real.get(rule_url).json()["revision"]
    saved = real.put(rule_url, json={"expectedRevision": revision, "rules": rules})
    assert saved.status_code == 200, saved.text
    assert real.get(rule_url).json()["rules"] == rules
    for path, before in zip(segments, ordinary, strict=True):
        after = real.get(path, params={"voice": voice})
        assert before.status_code == after.status_code == 200
        assert before.headers["X-Audio-Url"] == after.headers["X-Audio-Url"]
        assert before.headers["X-Word-Timings"] == after.headers["X-Word-Timings"]
        assert before.content == after.content

    for rule in rules:
        params = {"voiceId": voice, "pace": 1}
        pace_rule = {key: value for key, value in rule.items() if key != "emphasis"}
        before = real.post(rule_url + "/preview", json={**params, "rule": pace_rule})
        after = real.post(rule_url + "/preview", json={**params, "rule": rule})
        assert before.status_code == after.status_code == 200
        assert before.headers["X-Audio-Url"] == after.headers["X-Audio-Url"]
        assert before.content == after.content

    export, _ = decode(wav_export(real, document, voice))
    np.testing.assert_array_equal(export, np.concatenate([decode(response)[0] for response in ordinary]))


def test_piper_voices_and_pace(piper: TestClient) -> None:
    text = "The last train left the station. We watched its lights disappear down the track."
    previews: list[np.ndarray] = []
    for voice in ("piper:kristin", "piper:norman"):
        path = f"/api/voices/{voice}/preview"
        normal, rate = decode(piper.post(path, json={"text": text, "pace": 1.0}))
        fast, fast_rate = decode(piper.post(path, json={"text": text, "pace": 1.5}))
        assert rate == fast_rate == 22_050
        assert_speech(normal, rate, min_s=1.5)
        assert_speech(fast, fast_rate)
        assert len(fast) < len(normal) * 0.85
        previews.append(normal)
    assert not np.array_equal(*previews), "Kristin and Norman returned identical audio"


def test_piper_exports_a_playable_mp3(piper: TestClient) -> None:
    document = piper.post(
        "/api/documents/text",
        json={"title": "Piper export", "text": "The ferry arrived as the sun rose above the harbor."},
    )
    assert document.status_code == 201, document.text
    started = piper.post(
        "/api/exports",
        json={"documentId": document.json()["id"], "voiceId": "piper:norman", "format": "mp3"},
    )
    assert started.status_code == 202, started.text
    job_id: str = started.json()["id"]
    job = wait_job(piper, job_id, stall_s=60)
    assert job["status"] == "succeeded", job

    response = piper.get(f"/api/exports/{job_id}/download")
    assert response.headers["content-type"] == "audio/mpeg"
    audio, rate = decode(response)
    assert_speech(audio, rate)


def test_chatterbox_clone_resembles_reference(real: TestClient, tmp_path: Path) -> None:
    if not (ENGINES / "chatterbox" / "installed.json").is_file():
        pytest.skip("Optional Chatterbox engine not installed")
    passage = (
        "Hello! I am recording a short sample so this app can learn the sound of my voice. On quiet mornings, "
        "I like to walk past the old bakery, where warm bread and fresh coffee fill the air."
    )
    # Consented test audio: a synthetic Kokoro voice stands in for a real speaker.
    reference = real.post("/api/voices/kokoro:bm_george/preview", json={"text": passage})
    profile = real.post(
        "/api/voice-profiles",
        params={"name": "Synthetic", "consent": "true", "source": "import"},
        content=reference.content,
    )
    assert profile.status_code == 201, profile.text
    voice_id = profile.json()["voiceId"]
    started = time.perf_counter()
    clone, rate = decode(
        real.post(f"/api/voices/{voice_id}/preview", json={"text": "This sentence never appeared in the reference."})
    )
    print(f"\nchatterbox: first clone {time.perf_counter() - started:.1f}s (includes model load)")
    assert_speech(clone, rate)
    unrelated = real.post("/api/voices/kokoro:af_heart/preview", json={"text": passage})
    paths = [
        save(tmp_path / "reference.wav", reference),
        tmp_path / "clone.wav",
        save(tmp_path / "other.wav", unrelated),
    ]
    sf.write(paths[1], clone, rate)
    ref, cloned, other = (unit(take.speaker_emb) for take in chatterbox(real).measure_takes(paths))
    print(f"chatterbox: clone similarity {ref @ cloned:.3f}, unrelated voice {ref @ other:.3f}")
    assert ref @ cloned > ref @ other + 0.05
    assert real.delete(f"/api/voice-profiles/{profile.json()['id']}").status_code == 204


def test_chatterbox_studio_voice_is_reproducible_and_resembles_the_speaker(real: TestClient, tmp_path: Path) -> None:
    if not (ENGINES / "chatterbox" / "installed.json").is_file():
        pytest.skip("Optional Chatterbox engine not installed")
    passages = [
        "The library opens at nine, but most mornings the first visitors arrive a little early, coffee in hand.",
        "Wait, you're telling me the whole thing was planned from the start? I can't believe nobody said a thing!",
        "Take a slow breath in, and let it out gently. Notice the steady rhythm of your own breathing.",
    ]
    takes = [
        save(tmp_path / f"take-{i}.wav", real.post("/api/voices/kokoro:bm_george/preview", json={"text": text}))
        for i, text in enumerate(passages)
    ]
    engine = chatterbox(real)
    features = engine.measure_takes(takes)
    assert all(len(f.speaker_emb) == 256 and len(f.xvector) == 192 and f.pitch_spread > 0 for f in features)
    identity = SpeakerIdentity(
        tuple(unit(np.mean([f.speaker_emb for f in features], axis=0)).tolist()),
        tuple(unit(np.mean([f.xvector for f in features], axis=0)).tolist()),
    )
    voice = tmp_path / "voice.safetensors"
    engine.build_voice(takes[0], voice, identity)
    text = ["This sentence never appeared in any of the takes."]
    first, second = tmp_path / "first.wav", tmp_path / "second.wav"
    scores = engine.audition(Audition(voice, text, [first], identity.speaker_emb, seed=7))
    engine.audition(Audition(voice, text, [second], identity.speaker_emb, seed=7))
    a, rate = sf.read(first, dtype="float32")
    b, _ = sf.read(second, dtype="float32")
    assert_speech(a, rate)
    assert a.shape == b.shape and float(np.max(np.abs(a - b))) < 1e-3  # saved voice + seed = same audio
    print(f"\nchatterbox: studio voice similarity {scores[0]:.3f}")
    assert scores[0] > 0.8


def test_chatterbox_studio_session_end_to_end(real: TestClient) -> None:
    if not (ENGINES / "chatterbox" / "installed.json").is_file():
        pytest.skip("Optional Chatterbox engine not installed")
    passages = [
        "Before the bridge was built, the only way across the river was a small ferry that ran every half hour.",
        "Oh no, I completely forgot! The meeting was today? At three? Is there any way we could still catch the end?",
        "There's something peaceful about early mornings, when the house is quiet and the light is soft.",
    ]
    session = real.post("/api/voice-sessions").json()["id"]
    for number, text in enumerate(passages, start=1):
        speech = real.post("/api/voices/kokoro:bm_george/preview", json={"text": text})
        take = real.put(f"/api/voice-sessions/{session}/takes/{number}", content=speech.content)
        assert take.status_code == 200 and take.json()["quality"]["ok"], take.text
    started = time.perf_counter()
    job = real.post(f"/api/voice-sessions/{session}/build").json()
    while (job := real.get(f"/api/jobs/{job['id']}").json())["status"] in ("queued", "running"):
        assert time.perf_counter() - started < 600
        time.sleep(0.5)
    assert job["status"] == "succeeded", job
    candidates = real.get(f"/api/voice-sessions/{session}").json()["candidates"]
    scores = [c["similarity"] for c in candidates]
    print(f"\nchatterbox: studio build {time.perf_counter() - started:.0f}s, scores {scores}")
    assert len(candidates) == 3 and candidates[0]["similarity"] > 0.8
    choice = {"candidate": candidates[0]["index"], "name": "Studio", "consent": True, "delivery": "steady"}
    profile = real.post(f"/api/voice-sessions/{session}/finish", json=choice).json()
    spoken, rate = decode(
        real.post(f"/api/voices/{profile['voiceId']}/preview", json={"text": "A brand new sentence."})
    )
    assert_speech(spoken, rate)
    assert real.delete(f"/api/voice-profiles/{profile['id']}").status_code == 204


def chatterbox(client: TestClient) -> ChatterboxEngine:
    services = cast(Services, client.app.state.services)  # type: ignore[attr-defined]
    return cast(ChatterboxEngine, services.engines.get("chatterbox"))


def save(path: Path, response) -> Path:  # type: ignore[no-untyped-def]
    assert response.status_code == 200, response.text
    path.write_bytes(response.content)
    return path


def unit(vector: tuple[float, ...]) -> np.ndarray:
    array = np.asarray(vector, dtype=np.float64)
    return array / np.linalg.norm(array)
