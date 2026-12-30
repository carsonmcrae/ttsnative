# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify worker device selection and recovery.
Scope: Deterministic local fixtures for Chatterbox and Kokoro.
Does NOT belong: Real-driver performance claims.

Opt-in provider qualification with pinned models, synthetic text and isolated test data."""

from __future__ import annotations

import json
import os
import time
from collections import Counter
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Literal

import numpy as np
import psutil
import pytest
import soundfile as sf

from ltts.config import REPO_ROOT, Settings
from ltts.engines.base import AudioClip, VoiceSpec
from ltts.engines.chatterbox import ARTIFACT as CHATTERBOX
from ltts.engines.chatterbox import ChatterboxEngine
from ltts.engines.chatterbox_env import lock_digest, read_marker
from ltts.engines.kokoro import ARTIFACT as KOKORO
from ltts.engines.kokoro import SAMPLE_RATE, KokoroEngine
from ltts.engines.kokoro_model import KokoroModel
from ltts.engines.word_timing import word_times
from ltts.hardware import detect_cpu, gpu_snapshot
from ltts.modelstore.store import ModelStore
from ltts.onnx import onnxruntime

pytestmark = pytest.mark.inference
CPU = "CPUExecutionProvider"
MODELS = Path(os.environ.get("LTTS_BENCHMARK_MODELS", REPO_ROOT / "data" / "models"))
PROVIDERS = {
    CPU: {},
    "CUDAExecutionProvider": {},
    "DmlExecutionProvider": {},
    "OpenVINOExecutionProvider": {"device_type": "GPU"},
    "CoreMLExecutionProvider": {"MLComputeUnits": "CPUAndGPU"},
    "MIGraphXExecutionProvider": {},
    "WebGpuExecutionProvider": {},
}
SENTENCES = (
    "The lighthouse keeper climbed the stairs.",
    "She checked the lantern and opened the door.",
    "The wind carried the sound of a distant bell.",
    "Below, three fishing boats returned to the harbor.",
)


@pytest.fixture
def benchmark_store() -> ModelStore:
    if os.environ.get("LTTS_BENCHMARK") not in ("quick", "full"):
        pytest.skip("Set LTTS_BENCHMARK=quick or full to run the performance benchmark")
    return ModelStore(MODELS, reserve_mb=0)


def exercise(synthesize: Callable[[str], AudioClip], texts: tuple[str, ...], *, timed: bool) -> dict[str, float]:
    start = time.perf_counter()
    clips = [synthesize(text) for text in texts]
    elapsed = time.perf_counter() - start
    seconds = 0.0
    timing_count = 0
    words = 0
    for text, clip in zip(texts, clips, strict=True):
        assert clip.sample_rate == SAMPLE_RATE
        assert clip.samples.ndim == 1 and np.isfinite(clip.samples).all()
        duration = clip.samples.size / clip.sample_rate
        assert 0.5 < duration < 30.0
        assert float(np.sqrt(np.mean(clip.samples**2))) > 0.01
        if timed:
            count = len(text.split())
            assert len(clip.word_times) in (0, count)
            assert all(0 <= start < end <= duration * 1000 + 1 for start, end in clip.word_times)
            words += count
            timing_count += len(clip.word_times)
        seconds += duration
    measurements = {"elapsedSeconds": elapsed, "audioSeconds": seconds, "realTimeFactor": elapsed / seconds}
    if timed:
        measurements["wordTimingCoverage"] = timing_count / words
    return measurements


def report(
    name: str, initialized_seconds: float, started: float, synthesize: Callable[[str], AudioClip], *, timed: bool
) -> None:
    first = exercise(synthesize, SENTENCES[:1], timed=timed)
    cold = time.perf_counter() - started
    warm = exercise(synthesize, SENTENCES[:1], timed=timed)
    if timed:
        assert first["wordTimingCoverage"] == warm["wordTimingCoverage"] == 1
    workloads = {"firstSentence": first, "warmSentence": warm}
    if os.environ["LTTS_BENCHMARK"] == "full":
        workloads["paragraph"] = exercise(synthesize, SENTENCES, timed=timed)
        workloads["sustained"] = exercise(synthesize, SENTENCES * 24, timed=timed)
    parent = psutil.Process()
    processes = [parent, *parent.children(recursive=True)]
    print(
        json.dumps(
            {
                "case": name,
                "cpu": detect_cpu(),
                "modelInitializationSeconds": initialized_seconds,
                "firstAudioAfterSeconds": cold,
                "workloads": workloads,
                "processResidentBytesAfterWorkload": sum(process.memory_info().rss for process in processes),
                "systemAvailableBytesAfterWorkload": psutil.virtual_memory().available,
                "gpusAfterWorkload": [gpu.model_dump() for gpu in gpu_snapshot()],
            }
        )
    )


def test_benchmark_kokoro_provider(benchmark_store: ModelStore, tmp_path: Path) -> None:
    if not benchmark_store.is_installed(KOKORO):
        pytest.skip("Pinned Kokoro test model is absent")
    benchmark_store.require_intact(KOKORO)
    runtime = onnxruntime()

    provider = os.environ.get("LTTS_KOKORO_BENCHMARK_PROVIDER", CPU)
    assert provider in PROVIDERS, "Use a supported benchmark provider identifier"
    assert provider in runtime.get_available_providers(), f"{provider} is absent from this isolated runtime"
    options = runtime.SessionOptions()
    if provider == "DmlExecutionProvider":
        options.enable_mem_pattern = False
        options.execution_mode = runtime.ExecutionMode.ORT_SEQUENTIAL
    options.enable_profiling = provider != CPU
    options.profile_file_prefix = str(tmp_path / "kokoro")
    providers = [(provider, PROVIDERS[provider]), CPU] if provider != CPU else [CPU]
    started = time.perf_counter()
    session = runtime.InferenceSession(
        str(benchmark_store.file_path(KOKORO, "kokoro-v1.0.onnx")), sess_options=options, providers=providers
    )
    assert session.get_providers()[0] == provider, "The requested provider did not initialize"
    session.disable_fallback()
    kokoro = KokoroModel(session, str(benchmark_store.file_path(KOKORO, "voices-v1.0.bin")))
    initialized = time.perf_counter() - started

    def synthesize(text: str) -> AudioClip:
        data, timings = kokoro.create_timed(text, kokoro.get_voice_style("af_heart"), 1.0, "en-us")
        samples = np.asarray(data, dtype=np.float32)
        return AudioClip(samples, SAMPLE_RATE, word_times(text, timings, len(samples) / SAMPLE_RATE))

    report(f"Kokoro / {provider}", initialized, started, synthesize, timed=True)
    if provider != CPU:
        events = json.loads(Path(session.end_profiling()).read_text(encoding="utf-8"))
        counts = Counter(event["args"]["provider"] for event in events if "provider" in event.get("args", {}))
        assert counts[provider] > 0, "The initialized provider ran no profiled model nodes"
        print(json.dumps({"executedNodesByProvider": dict(counts)}))


@pytest.fixture
def chatterbox(
    benchmark_store: ModelStore, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Iterator[ChatterboxEngine]:
    python = Path(os.environ.get("LTTS_BENCHMARK_CHATTERBOX_PYTHON", ""))
    if not python.is_file() or not benchmark_store.is_installed(CHATTERBOX):
        pytest.skip("No existing Chatterbox test interpreter and pinned model")
    settings = Settings(env="test", data_dir=tmp_path, models_dir=MODELS, warm_up_engines=False)
    engine = ChatterboxEngine(settings, benchmark_store)
    extra = os.environ.get("LTTS_BENCHMARK_CHATTERBOX_RUNTIME", "cuda")
    assert extra in ("cpu", "cuda")
    python = python.absolute()
    record = read_marker(python.parent.parent.parent / "installed.json")
    digest = lock_digest(engine._project)
    if digest is None or record.get("lockSha256") != digest or (record.get("extra") or record.get("option")) != extra:
        pytest.skip("The existing Chatterbox interpreter must match the current lock and selected runtime")
    monkeypatch.setattr(ChatterboxEngine, "_python", property(lambda _: python))
    engine._root.mkdir(parents=True)
    engine._marker.write_text(json.dumps(record), encoding="utf-8")
    try:
        yield engine
    finally:
        engine.close()


@pytest.mark.parametrize("device", ["cpu", "cuda"])
def test_benchmark_chatterbox(chatterbox: ChatterboxEngine, device: Literal["cpu", "cuda"]) -> None:
    chatterbox.set_preference(device)
    started = time.perf_counter()
    loaded = chatterbox._ensure_worker()
    initialized = time.perf_counter() - started
    assert loaded["device"] == device
    report(
        f"Chatterbox / {device} / torch {loaded['torch']}",
        initialized,
        started,
        lambda text: chatterbox.synthesize(text, VoiceSpec("default"), 1.0),
        timed=False,
    )
    performance = chatterbox.info().performance
    assert performance and performance.last_inference_device == device


def test_chatterbox_clone_with_cuda_and_cpu_fallback(
    chatterbox: ChatterboxEngine, benchmark_store: ModelStore, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    if os.environ.get("LTTS_BENCHMARK_CLONING") != "1":
        pytest.skip("Set LTTS_BENCHMARK_CLONING=1 to qualify CUDA voice cloning and CPU fallback")
    if not benchmark_store.is_installed(KOKORO):
        pytest.skip("Pinned Kokoro test model is required to make the synthetic reference recording")
    kokoro = KokoroEngine(benchmark_store)
    try:
        reference = [kokoro.synthesize(text, VoiceSpec("af_heart"), 1.0).samples for text in (*SENTENCES, SENTENCES[0])]
    finally:
        kokoro.close()
    path = tmp_path / "synthetic-reference.wav"
    sf.write(path, np.concatenate(reference), SAMPLE_RATE)
    voice = VoiceSpec("benchmark", reference_path=path)

    def synthesize(text: str) -> AudioClip:
        return chatterbox.synthesize(text, voice, 1.0)

    chatterbox.set_preference("cuda")
    exercise(synthesize, SENTENCES[:1], timed=False)
    cuda = chatterbox.info().performance
    assert cuda and cuda.last_inference_device == "cuda" and cuda.notice is None

    chatterbox.set_preference("auto")
    monkeypatch.setenv("CUDA_VISIBLE_DEVICES", "-1")
    exercise(synthesize, SENTENCES[:1], timed=False)
    fallback = chatterbox.info().performance
    assert fallback and fallback.last_inference_device == "cpu" and fallback.diagnostic_code
