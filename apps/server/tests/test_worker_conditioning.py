# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Check Chatterbox voice selection, speech prompt separation and copy detection.

Scope: The worker's narration and audition handlers using synthetic conditioning and a failing renderer.
Does NOT belong: Real model inference or listening evaluation.
"""

from __future__ import annotations

import importlib
import os
import runpy
import sys
from collections.abc import Iterator
from contextlib import contextmanager, nullcontext
from pathlib import Path
from types import ModuleType, SimpleNamespace
from typing import Any

import numpy as np
import pytest

from ltts.config import REPO_ROOT


def _worker(monkeypatch: pytest.MonkeyPatch) -> tuple[Any, ModuleType]:
    monkeypatch.syspath_prepend(str(REPO_ROOT / "apps" / "chatterbox-worker" / "src"))
    compat = importlib.import_module("ltts_chatterbox_worker.compat")
    studio = importlib.import_module("ltts_chatterbox_worker.studio")
    with monkeypatch.context() as startup:
        startup.setattr(os, "environ", os.environ.copy())
        startup.setattr(compat, "install_pkg_resources_shim", lambda: False)
        startup.setattr(compat, "preload_vc_runtime", lambda _path: [])
        worker = runpy.run_module("ltts_chatterbox_worker.__main__")["Worker"]()

    return worker, studio


def test_interrupted_audition_does_not_change_the_resumed_narration_voice(monkeypatch: pytest.MonkeyPatch) -> None:
    worker, studio = _worker(monkeypatch)
    worker.model = SimpleNamespace(conds="default voice", t3=object(), sr=24_000, device="cpu")
    worker.default_conds = worker.model.conds
    monkeypatch.setitem(sys.modules, "librosa", SimpleNamespace())
    monkeypatch.setitem(sys.modules, "soundfile", SimpleNamespace(write=lambda *_args, **_kwargs: None))
    monkeypatch.setitem(sys.modules, "chatterbox.models.s3tokenizer", SimpleNamespace(S3_SR=16_000))
    monkeypatch.setattr(studio, "load_conditioning", lambda path, *_args: path)
    voices: list[str] = []

    def generate(model: SimpleNamespace, text: str, *_args: object) -> np.ndarray:
        voices.append(model.conds)
        if text == "Preview.":
            raise RuntimeError("interrupted preview")
        return np.zeros(2, dtype=np.float32)

    monkeypatch.setattr(studio, "generate", generate)
    narration = {"conditioning": "narrator", "text": "Narration.", "output": "narration.wav"}
    worker.synthesize(narration)
    with pytest.raises(RuntimeError, match="interrupted preview"):
        worker.audition(
            {"conditioning": "preview", "texts": ["Preview."], "outputs": ["preview.wav"], "speakerEmb": [1]}
        )
    worker.synthesize(narration)

    assert voices == ["narrator", "preview", "narrator"]


def test_guard_checks_spoken_tokens_without_mutating_shared_decoder(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.syspath_prepend(str(REPO_ROOT / "apps" / "chatterbox-worker" / "src"))
    guard = importlib.import_module("ltts_chatterbox_worker.prompt_guard")
    prompt = SimpleNamespace(cond_prompt_speech_tokens=np.arange(32).reshape(1, -1))
    output = np.arange(13, 28)
    decoder = SimpleNamespace(inference_turbo=lambda **_kwargs: output)
    model = SimpleNamespace(t3=decoder)
    checked = guard.checked_model(model)
    with pytest.raises(guard.CopiedSpeechError):
        checked.t3.inference_turbo(t3_cond=prompt)
    assert model.t3 is decoder and model.t3.inference_turbo(t3_cond=prompt) is output
    output = np.arange(90, 110)
    assert checked.t3.inference_turbo(t3_cond=prompt) is output
    output = np.zeros(32, dtype=int)
    prompt.cond_prompt_speech_tokens = output
    assert checked.t3.inference_turbo(t3_cond=prompt) is output


def test_copy_guard_includes_a_brief_divergence_but_not_unrelated_words(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.syspath_prepend(str(REPO_ROOT / "apps" / "chatterbox-worker" / "src"))
    guard = importlib.import_module("ltts_chatterbox_worker.prompt_guard")
    reference = np.arange(12)
    prompt = SimpleNamespace(cond_prompt_speech_tokens=reference)
    output = reference.copy()
    decoder = SimpleNamespace(inference_turbo=lambda **_kwargs: output)
    checked = guard.checked_model(SimpleNamespace(t3=decoder))
    output[5] = 999
    with pytest.raises(guard.CopiedSpeechError):
        checked.t3.inference_turbo(t3_cond=prompt)
    output = np.insert(np.delete(reference, 4), 8, 999)
    with pytest.raises(guard.CopiedSpeechError):
        checked.t3.inference_turbo(t3_cond=prompt)
    output[0] = 1000
    assert checked.t3.inference_turbo(t3_cond=prompt) is output


def test_prompt_cut_keeps_contiguous_speech_and_leaves_fragile_prompts_alone(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.syspath_prepend(str(REPO_ROOT / "apps" / "chatterbox-worker" / "src"))
    guard = importlib.import_module("ltts_chatterbox_worker.prompt_guard")
    pause = [4299] * 4
    assert guard._prompt_start(pause + list(range(32)) + pause + list(range(155))) == 40
    assert guard._prompt_start(list(range(120))) == 0
    assert guard._prompt_start(list(range(55)) + pause * 40) == 0
    assert guard._prompt_start(list(range(25)) + [33] * 175) == 0
    assert guard._prompt_start(pause * 12 + list(range(180))) == 0
    assert guard._prompt_start([]) == 0


def test_clones_keep_speaker_and_acoustics_without_continuing_the_recording(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    worker, studio = _worker(monkeypatch)
    original = np.arange(175).reshape(1, -1)
    styled = original + 1000
    speaker, cached_embedding, acoustic = object(), object(), object()
    seen: list[tuple[str, Any]] = []
    saved: list[SimpleNamespace] = []
    written: list[str] = []
    output = np.arange(2000, 2012)

    def load(path: str, _device: str, style: str | None = None) -> SimpleNamespace:
        t3 = SimpleNamespace(
            speaker_emb=speaker,
            cond_prompt_speech_tokens=styled if style else original,
            cond_prompt_speech_emb=cached_embedding,
        )
        voice = SimpleNamespace(t3=t3, gen={"embedding": acoustic, "prompt_token": path})
        saved.append(voice)
        return voice

    def decode(t3_cond: SimpleNamespace, text: str) -> np.ndarray:
        assert t3_cond.speaker_emb is speaker
        assert t3_cond.cond_prompt_speech_emb is None
        seen.append((text, t3_cond.cond_prompt_speech_tokens))
        t3_cond.cond_prompt_speech_emb = object()  # the upstream decoder writes its memoized embedding
        return output

    class Model:
        sr = 24_000
        t3 = SimpleNamespace(inference_turbo=decode)
        conds: Any = "default"

        def prepare_conditionals(self, path: str) -> None:
            self.conds = load(path, "cpu")

        def generate(self, text: str) -> Any:
            self.t3.inference_turbo(t3_cond=self.conds.t3, text=text)
            assert self.conds.gen["embedding"] is acoustic
            self.conds.gen["prompt_token"] = "recast"  # S3Gen writes converted tensors into the dict
            wave = SimpleNamespace(numpy=lambda: np.zeros(2, dtype=np.float32))
            wave.cpu = wave.detach = lambda: wave
            wave.squeeze = lambda _axis: wave
            return wave

    worker.model = Model()
    worker.default_conds = worker.model.conds
    monkeypatch.setattr(studio, "load_conditioning", load)
    monkeypatch.setitem(sys.modules, "torch", SimpleNamespace(inference_mode=nullcontext))
    sink = SimpleNamespace(write=lambda path, *_args, **_kwargs: written.append(path))
    monkeypatch.setitem(sys.modules, "soundfile", sink)
    source, style = tmp_path / "base", tmp_path / "style"
    source.write_bytes(b"first")
    style.write_bytes(b"style")
    request = {"text": "A new sentence.", "output": "synth.wav"}
    reference = {**request, "reference": str(source)}
    built = {**request, "conditioning": str(source)}
    with_style = {**built, "style": str(style)}
    for item in (reference, reference, built, with_style, built):
        assert worker.synthesize(item)["output"] == request["output"]
    assert [text for text, _ in seen] == [request["text"]] * 5
    assert all(np.array_equal(seen[i][1], original[:, 25:]) for i in (0, 1, 2, 4))
    assert np.array_equal(seen[3][1], styled[:, 25:])
    assert len(saved) == 3  # reference, studio voice and explicit style have separate caches
    source.write_bytes(b"another recording")
    worker.synthesize(reference)
    style.write_bytes(b"replaced style")
    worker.synthesize(with_style)
    assert len(saved) == 5
    assert all(v.t3.cond_prompt_speech_emb is cached_embedding for v in saved)
    assert all(v.gen["prompt_token"] == str(source) for v in saved)
    assert worker.model.conds == "default"
    assert worker._render_model({}).conds == "default"
    output = original[:, :20].copy()
    assert worker.synthesize(reference) == {"copiedSpeech": True}
    output = styled.copy()
    assert worker.synthesize(with_style) == {"copiedSpeech": True}
    assert len(written) == 7


def test_a_missing_voice_is_never_served_from_the_worker_cache(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    worker, studio = _worker(monkeypatch)
    worker.model = SimpleNamespace(conds="default", t3=object())
    monkeypatch.setattr(studio, "load_conditioning", lambda path, *_args: Path(path).read_bytes())
    source = tmp_path / "synthetic"
    source.write_bytes(b"example")
    request = {"conditioning": str(source)}
    assert worker._render_model(request).conds == b"example"
    source.rename(tmp_path / "relocated")
    with pytest.raises(FileNotFoundError):
        worker._render_model(request)
    assert worker.model.conds == "default"


@pytest.mark.parametrize("device", ["cpu", "cuda", "mps"])
def test_interrupted_preview_restores_the_training_seed_on_the_selected_device(
    device: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.syspath_prepend(str(REPO_ROOT / "apps" / "chatterbox-worker" / "src"))
    studio = importlib.import_module("ltts_chatterbox_worker.studio")
    streams = {"cpu": 1, "cuda": 2, "mps": 3}
    before = streams.copy()

    @contextmanager
    def fork_rng(devices: list[SimpleNamespace], device_type: str) -> Iterator[None]:
        assert device_type == device
        assert [target.type for target in devices] == ([] if device == "cpu" else [device])
        try:
            yield
        finally:
            for name in ["cpu", *(target.type for target in devices)]:
                streams[name] = before[name]

    def generator(name: str) -> SimpleNamespace:
        return SimpleNamespace(manual_seed=lambda seed: streams.update({name: seed}))

    torch = SimpleNamespace(
        random=SimpleNamespace(fork_rng=fork_rng, default_generator=generator("cpu")),
        device=lambda name: SimpleNamespace(type=name),
        get_device_module=generator,
    )
    monkeypatch.setitem(sys.modules, "torch", torch)
    with pytest.raises(RuntimeError, match="interrupted"), studio._render_seed(SimpleNamespace(device=device), 51):
        assert streams == {**before, "cpu": 51, device: 51}
        raise RuntimeError("interrupted")
    assert streams == before
