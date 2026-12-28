# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Measure the loudness and peak protection of the shared synthesis path.

Scope: Quiet speech, pauses, noise, sparse peaks, multiple voices, effects, cache revisions
and WAVs returned by the preview, document playback and export endpoints.
Does NOT belong: Engine inference, microphone calibration or the device's volume control.
"""

from __future__ import annotations

import io
from dataclasses import replace

import numpy as np
import pytest
import soundfile as sf
from fastapi.testclient import TestClient

from conftest import FakeEngine, wait_job
from ltts.container import Services
from ltts.engines.base import AudioClip, VoiceSpec
from ltts.errors import SynthesisError
from ltts.synthesis import cache
from ltts.synthesis.render import PIECE_GAP_S, Piece, RenderJob, render
from ltts.synthesis.speech_levels import level_speech

RATE = 24_000
LIMIT = 10 ** (-3.1 / 20)


def _tone(db: float = -23, rate: int = RATE) -> np.ndarray:
    carrier = np.sin(2 * np.pi * 200 * np.arange(rate) / rate)
    return (carrier * np.sqrt(2) * 10 ** (db / 20)).astype(np.float32)


def _rms(samples: np.ndarray) -> float:
    return float(10 * np.log10(np.mean(np.square(samples, dtype=np.float64))))


@pytest.mark.parametrize(("input_db", "expected_db"), [(-23, -18), (-25, -19), (-35, -29)])
def test_only_active_speech_sets_the_gain(input_db: int, expected_db: int) -> None:
    samples = np.pad(_tone(input_db), (RATE, RATE * 2))
    original = samples.copy()
    adjusted = level_speech(samples, RATE)
    assert _rms(adjusted[RATE : 2 * RATE]) == pytest.approx(expected_db, abs=0.01)
    assert adjusted.dtype == np.float32 and np.array_equal(samples, original)
    np.testing.assert_allclose(adjusted, original * 10 ** ((expected_db - input_db) / 20), atol=1e-7)


def test_silence_short_clips_hiss_dc_and_loud_speech_are_not_boosted() -> None:
    hiss = np.random.default_rng(13).normal(0, 0.035, RATE).astype(np.float32)
    for clip in (
        np.zeros(0, dtype=np.float32),
        np.zeros(RATE, dtype=np.float32),
        _tone()[:100],
        _tone(-60),
        np.full(RATE, 0.06, dtype=np.float32),
        hiss,
        _tone(-13),
    ):
        assert level_speech(clip, RATE) is clip
    overloaded = _tone(-1)
    np.testing.assert_allclose(level_speech(overloaded, RATE), overloaded / np.sqrt(2), atol=1e-7)


@pytest.mark.parametrize("bad", [np.nan, np.inf, -np.inf])
def test_bad_engine_samples_cannot_enter_the_audio_cache(bad: float) -> None:
    with pytest.raises(SynthesisError, match="invalid audio"):
        level_speech(np.array([0.25, bad], dtype=np.float32), RATE)


def test_rare_peaks_are_protected_even_in_a_partial_last_frame() -> None:
    frame = RATE // 100
    samples = np.pad(_tone(), (0, 17))
    samples[[0, RATE // 2, -1]] = [-LIMIT, LIMIT, 1.0]
    adjusted = level_speech(samples, RATE)
    assert len(adjusted) == len(samples)
    assert np.max(np.abs(adjusted)) <= LIMIT + 1e-6
    assert adjusted[[0, RATE // 2, -1]] == pytest.approx([-LIMIT, LIMIT, LIMIT], abs=1e-6)
    # One high consonant should not prevent a useful lift elsewhere, or clip neighbouring samples.
    steady = slice(3 * frame, 45 * frame)
    assert _rms(adjusted[steady]) == pytest.approx(-18, abs=0.2)
    gain = adjusted[frame + 1] / samples[frame + 1]
    stable = adjusted[steady.start + 1] / samples[steady.start + 1]
    assert 0.99 < gain < 1.01
    np.testing.assert_allclose(adjusted[steady], samples[steady] * stable, atol=1e-7)
    # The release rises smoothly over the following frame instead of a jump in gain.
    release = slice(frame, 2 * frame)
    nonzero = np.abs(samples[release]) > 1e-5
    changes = np.diff(adjusted[release][nonzero] / samples[release][nonzero])
    assert np.min(changes) >= 0 and np.max(changes) < 0.02


def test_frequent_peaks_reduce_the_constant_gain_without_pumping() -> None:
    samples = _tone()
    samples[:: RATE // 10] = 0.7
    adjusted = level_speech(samples, RATE)
    np.testing.assert_allclose(adjusted, samples * (LIMIT / 0.7), atol=1e-7)
    assert np.max(adjusted) == pytest.approx(LIMIT, abs=1e-6)


def test_each_voice_is_levelled_before_effects_and_pauses(
    services: Services, engines: dict[str, FakeEngine], monkeypatch: pytest.MonkeyPatch
) -> None:
    words = ((0, 1000),)

    def speech(text: str, voice: VoiceSpec, pace: float) -> AudioClip:
        rate = RATE if text == "First" else 16_000
        return AudioClip(_tone(-23 if text == "First" else -21, rate), rate, words)

    for engine in engines.values():
        monkeypatch.setattr(engine, "synthesize", speech)
    voice = services.engines.resolve("kokoro:alpha")
    second = services.engines.resolve("chatterbox:alpha")
    job = RenderJob((Piece(voice, voice.spec, "First"),), "sentence", 1.0, pause_ms=500)
    plain = render(job)
    aside = render(replace(job, effect="quiet"))
    assert plain.word_times == words and not aside.word_times
    assert plain.samples.size == aside.samples.size == RATE * 1.5
    assert not np.any(plain.samples[RATE:])
    assert _rms(aside.samples[:RATE]) - _rms(plain.samples[:RATE]) == pytest.approx(-7, abs=0.1)
    dialogue = render(replace(job, pieces=(*job.pieces, Piece(second, second.spec, "Second"))))
    offset = RATE + int(RATE * PIECE_GAP_S)
    assert dialogue.sample_rate == RATE and dialogue.samples.size == offset + RATE * 1.5
    assert _rms(dialogue.samples[:RATE]) == pytest.approx(-18, abs=0.1)
    assert _rms(dialogue.samples[offset : offset + RATE]) == pytest.approx(-18, abs=0.1)


def test_preview_library_and_export_share_the_new_levels_without_reusing_old_audio(
    loopback_client: TestClient, engines: dict[str, FakeEngine], monkeypatch: pytest.MonkeyPatch
) -> None:
    client = loopback_client
    voice = "kokoro:alpha"
    passage = {"text": "A local test sentence."}
    preview = f"/api/voices/{voice}/preview"
    with monkeypatch.context() as previous:
        previous.setattr(cache, "PIPELINE_VERSION", 1)
        old = client.post(preview, json=passage)
    assert old.status_code == 200

    def quiet(text: str, voice: VoiceSpec, pace: float) -> AudioClip:
        return AudioClip(_tone(), RATE)

    monkeypatch.setattr(engines["kokoro"], "synthesize", quiet)
    updated = client.post(preview, json=passage)
    assert updated.headers["X-Audio-Url"] != old.headers["X-Audio-Url"]
    doc = client.post("/api/documents/text", json={**passage, "title": "Levels"}).json()
    playback = client.get(f"/api/documents/{doc['id']}/segments/0/audio", params={"voice": voice})
    job = client.post("/api/simple-tts/export", params={"voiceId": voice}, json=passage).json()
    assert wait_job(client, job["id"])["status"] == "succeeded"
    export = client.get(f"/api/exports/{job['id']}/download")
    for response in (updated, playback, export):
        assert response.status_code == 200
        samples, rate = sf.read(io.BytesIO(response.content), dtype="float32")
        assert _rms(samples[:rate]) == pytest.approx(-18, abs=0.1)
        assert np.max(np.abs(samples)) <= LIMIT
