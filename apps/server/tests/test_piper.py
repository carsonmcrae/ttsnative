# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify the Piper engine without downloading model weights.

Scope: Catalog metadata, the install lifecycle, inference input and audio error handling.
Does NOT belong: Real-model inference tests, which are in test_inference.py.
"""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from unittest.mock import AsyncMock, Mock

import numpy as np
import pytest

from ltts.engines.base import VoiceSpec
from ltts.engines.piper import ARTIFACT, ENGLISH, RUSSIAN, PiperEngine, PiperPack
from ltts.errors import ConflictError, EngineUnavailableError, SynthesisError
from ltts.jobs import JobContext
from ltts.modelstore.store import Damage, ModelDamagedError, ModelStore
from ltts.synthesis.router import PreviewRequest, preview_voice


@pytest.fixture
def store() -> Mock:
    store = Mock(spec=ModelStore)
    store.is_installed.return_value = False
    store.damage.return_value = []
    store.installed_bytes.return_value = 0
    store.artifact.return_value = Mock(label="LibriVox voice pack", license="Public domain", total_bytes=127_072_694)
    return store


def test_catalog_discloses_two_ungraded_downloadable_voices(store: Mock) -> None:
    engine = PiperEngine(store)
    assert engine.revision().startswith(ARTIFACT)
    assert engine.info().status == "not_installed"
    assert engine.info().device is None
    assert engine.info().optional
    assert engine.info().install_options[0].download_bytes == 127_072_694
    voices = engine.voices()
    assert [(v.id, v.name, v.gender) for v in voices] == [
        ("piper:kristin", "Kristin", "female"),
        ("piper:norman", "Norman", "male"),
    ]
    assert all(v.quality_grade is None and not v.available and "LibriVox" in v.attribution for v in voices)
    engine.warm_up()
    store.require_intact.assert_not_called()

    with pytest.raises(EngineUnavailableError) as exc:
        engine.synthesize("Hello.", VoiceSpec("kristin"), 1.0)
    assert exc.value.code == "engine_not_installed"
    with pytest.raises(SynthesisError, match="doesn't exist"):
        engine.synthesize("Hello.", VoiceSpec("other"), 1.0)


def test_install_progress_repair_damage_and_uninstall(store: Mock) -> None:
    engine = PiperEngine(store)
    context = Mock(spec=JobContext, canceled=False)
    with pytest.raises(ConflictError, match="Choose the LibriVox"):
        engine.install(context, "other")
    with pytest.raises(ConflictError, match="already up to date"):
        engine.update(context)
    store.install.assert_not_called()

    def download(artifact, progress, canceled):
        assert artifact == ARTIFACT
        progress(25, 100, "weights")
        assert not canceled()

    store.install.side_effect = download
    assert engine.install(context, "default") == {"artifact": ARTIFACT}
    context.update.assert_called_once_with(0.25, "Downloading the LibriVox voice pack…")
    store.is_installed.return_value = True
    assert engine.info().status == "ready"
    assert engine.info().device == "cpu"
    assert all(v.available for v in engine.voices())

    store.damage.return_value = [Damage("weights", "checksum")]
    store.require_intact.side_effect = ModelDamagedError("Damaged")
    assert engine.info().status == "needs_repair"
    assert engine.info().damaged_files == ["weights"]
    assert not engine.is_ready()
    with pytest.raises(ModelDamagedError, match="Damaged"):
        engine.synthesize("Hello.", VoiceSpec("kristin"), 1.0)
    assert engine.repair(context) == {"artifact": ARTIFACT}
    engine.uninstall()
    store.remove.assert_called_once_with(ARTIFACT)


def test_russian_pack_installs_independently(store: Mock) -> None:
    store.is_installed.side_effect = lambda artifact: artifact == ARTIFACT
    english = PiperEngine(store)
    russian = PiperEngine(store, RUSSIAN)
    assert english.is_ready() and not russian.is_ready()
    [denis] = russian.voices()
    assert (denis.id, denis.name, denis.language, denis.language_code) == (
        "piper-ru:denis",
        "Denis",
        "Russian (Russia)",
        "ru-ru",
    )
    assert not denis.available and "CC0" in denis.attribution
    assert russian.info().name == "Piper Russian"
    assert russian.info().install_options[0].label == "Russian voice pack"
    assert russian.install(Mock(spec=JobContext), None) == {"artifact": RUSSIAN.artifact}
    assert store.install.call_args.args[0] == RUSSIAN.artifact
    russian.uninstall()
    store.remove.assert_called_once_with(RUSSIAN.artifact)


def test_russian_voice_preview_uses_russian_sample_unless_the_user_supplies_text(tmp_path: Path) -> None:
    services = Mock()
    services.synthesis.render = AsyncMock(
        return_value=Mock(path=tmp_path / "preview.wav", duration_s=1.0, key="preview")
    )
    request = Mock()
    voice_id = "piper-ru:denis"
    asyncio.run(preview_voice(request, services, voice_id, PreviewRequest()))
    assert services.synthesis.render.call_args.args[1].startswith("Смотритель маяка")
    custom = "Сегодня хорошая погода."
    asyncio.run(preview_voice(request, services, voice_id, PreviewRequest(text=custom)))
    assert services.synthesis.render.call_args.args[1] == custom


@pytest.mark.parametrize(
    ("pack", "key", "text", "normalized", "locale"),
    [
        (ENGLISH, "kristin", "Hi \n there!", "Hi there!", "en-us"),
        (RUSSIAN, "denis", "Добрый \n день!", "Добрый день!", "ru"),
    ],
)
def test_loaded_model_receives_padded_phonemes_and_native_pace(
    store: Mock,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    pack: PiperPack,
    key: str,
    text: str,
    normalized: str,
    locale: str,
) -> None:
    config = tmp_path / "voice.json"
    config.write_text(
        json.dumps(
            {
                "inference": {"noise_scale": 0.6, "length_scale": 1.0, "noise_w": 0.8},
                "phoneme_id_map": {"^": [1], "$": [2], "_": [0], "a": [3], "̃": [4], "!": [5]},
            }
        ),
        encoding="utf-8",
    )
    store.file_path.side_effect = lambda _artifact, name: config if name.endswith(".json") else tmp_path / name
    store.is_installed.return_value = True
    session = Mock()
    session.run.return_value = [np.array([[[0.2, 0.4]]], dtype=np.float32)]
    runtime = Mock(InferenceSession=Mock(return_value=session))
    tokenizer = Mock()
    tokenizer.phonemize.return_value = "ã!☃"
    monkeypatch.setattr("ltts.engines.piper.onnxruntime", lambda: runtime)
    monkeypatch.setattr("kokoro_onnx.tokenizer.Tokenizer", Mock(return_value=tokenizer))
    engine = PiperEngine(store, pack)
    voice = VoiceSpec(key)
    clip = engine.synthesize(text, voice, 3.0)
    runtime.InferenceSession.assert_called_once_with(
        str(tmp_path / f"{pack.filename_locale}-{key}-medium.onnx"), providers=["CPUExecutionProvider"]
    )
    tokenizer.phonemize.assert_called_once_with(normalized, lang=locale)
    _, feeds = session.run.call_args.args
    np.testing.assert_array_equal(feeds["input"], [[1, 0, 3, 0, 4, 0, 5, 0, 2]])
    np.testing.assert_array_equal(feeds["input_lengths"], [9])
    np.testing.assert_allclose(feeds["scales"], [0.6, 0.5, 0.8])
    assert clip.sample_rate == 22_050
    assert clip.word_times == ()
    np.testing.assert_allclose(clip.samples, [0.2, 0.4])
    engine.synthesize("Hi!", voice, 0.1)
    np.testing.assert_allclose(session.run.call_args.args[1]["scales"], [0.6, 2.0, 0.8])
    assert runtime.InferenceSession.call_count == 1
    assert store.require_intact.call_count == 2

    for samples in [np.array([]), np.array([np.inf])]:
        session.run.return_value = [samples]
        with pytest.raises(SynthesisError) as exc:
            engine.synthesize("Hi!", voice, 1.0)
        assert exc.value.code == "synthesis_invalid_audio"
    session.run.side_effect = ValueError("Private input")
    with pytest.raises(SynthesisError, match="couldn't speak"):
        engine.synthesize("Hi!", voice, 1.0)

    engine.close()
    runtime.InferenceSession.side_effect = ValueError("Unusable ONNX graph")
    with pytest.raises(EngineUnavailableError) as exc:
        engine.synthesize("Hi!", voice, 1.0)
    assert exc.value.code == "engine_load_failed"
    assert engine.info().status == "error"
    engine.close()
    assert engine.info().status == "ready"
