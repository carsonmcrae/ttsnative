# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify the Qwen adapter and optional pack lifecycle.

Scope: One worker and model at a time, readiness, reference resolution and safe WAV staging.
Does NOT belong: Worker CUDA internals, real GPU qualification, or pack downloads.
"""

from __future__ import annotations

import threading
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace
from typing import Any, cast
from unittest.mock import Mock

import numpy as np
import pytest
import soundfile as sf

from ltts.config import Settings
from ltts.engines import qwen_designer as qwen
from ltts.engines.base import VoiceSpec
from ltts.engines.worker_client import WorkerAcceleratorError, WorkerError
from ltts.errors import ConflictError, EngineUnavailableError, SynthesisError
from ltts.jobs import JobContext
from ltts.modelstore.store import ModelStore

TEXT = "The harbor bell could be heard from the road."


class FakeWorker:
    def __init__(self, argv: list[str], env: dict[str, str], cwd: Path, idle_s: float):
        self.argv, self.env, self.cwd, self.idle_s = argv, env, cwd, idle_s
        self.running = False
        self.loaded: dict[str, Any] | None = None
        self.closed = False
        self.requests: list[tuple[str, dict[str, Any]]] = []

    def loaded_for_call(self) -> dict[str, Any] | None:
        return self.loaded if self.running else None

    def close(self) -> None:
        self.closed = True
        self.running = False
        self.loaded = None

    def call(self, operation: str, _timeout: float, **fields: Any) -> dict[str, Any]:
        self.running = True
        self.requests.append((operation, fields))
        if operation == "load":
            return {"device": "cuda"}
        sf.write(fields["output"], np.full(2400, 0.2, dtype=np.float32), qwen.SAMPLE_RATE, subtype="PCM_16")
        return {}


@pytest.fixture
def engine(
    settings: Settings, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Iterator[tuple[qwen.QwenDesignerEngine, SimpleNamespace]]:
    root = tmp_path / "pack"
    root.mkdir()
    settings.path("tmp").mkdir(parents=True, exist_ok=True)
    assets = tmp_path / "assets"
    assets.mkdir()
    monkeypatch.setattr(qwen, "_ASSETS", assets)
    pack = SimpleNamespace(
        runtime=Mock(return_value=root),
        blocked_reason=Mock(return_value="Missing a compatible GPU."),
        installed_bytes=Mock(return_value=5),
        needs_repair=Mock(return_value=False),
        update_available=Mock(return_value=False),
        verify=Mock(),
        install=Mock(return_value={"ready": True}),
        uninstall=Mock(),
        download_bytes=100,
        disk_bytes=200,
    )
    monkeypatch.setattr(qwen, "QwenDesignerPack", lambda _settings: pack)
    monkeypatch.setattr(qwen, "WorkerClient", FakeWorker)
    monkeypatch.setattr(qwen, "prepare_vc_runtime", Mock(return_value=root))
    instance = qwen.QwenDesignerEngine(settings, Mock(spec=ModelStore))
    yield instance, pack
    instance.close()


def narrator_files() -> tuple[Path, Path]:
    reference, transcript = qwen._narrator_files()
    reference.touch()
    transcript.write_text(TEXT, encoding="utf-8")
    return reference, transcript


def live_worker(instance: qwen.QwenDesignerEngine) -> FakeWorker:
    worker = instance._worker
    assert isinstance(worker, FakeWorker)
    return worker


def test_qwen_reports_available_install_size_repair_and_matching_bundled_assets(
    engine: tuple[qwen.QwenDesignerEngine, SimpleNamespace],
) -> None:
    instance, pack = engine
    pack.runtime.return_value = None
    pack.installed_bytes.return_value = 0
    assert not instance.is_ready() and instance.voices() == []
    info = instance.info()
    assert info.status == "not_installed" and info.blocked_reason == "Missing a compatible GPU."
    option = info.install_options[0]
    assert (option.id, option.download_bytes, option.disk_bytes) == ("default", 100, 200)
    reference, transcript = narrator_files()
    transcript.unlink()
    assert instance.voices() == []
    transcript.write_text(TEXT, encoding="utf-8")
    (voice,) = instance.voices()
    assert voice.id == "qwen-designer:harbor-narrator" and not voice.available
    assert voice.credit.startswith("Synthetic voice")
    assert reference.exists()
    pack.needs_repair.return_value = True
    pack.installed_bytes.return_value = 5
    assert instance.info().status == "needs_repair"
    pack.runtime.return_value = reference.parent
    pack.update_available.return_value = True
    assert instance.info().update_available and instance.voices()[0].available
    assert instance.revision()
    instance.warm_up()
    assert instance._worker is None


def test_candidate_reuses_loaded_model_and_worker_reloads_after_idling(
    engine: tuple[qwen.QwenDesignerEngine, SimpleNamespace], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    instance, pack = engine
    for setting in ("HF_HOME", "HF_HUB_CACHE", "TRANSFORMERS_CACHE", "HUGGINGFACE_HUB_CACHE"):
        monkeypatch.setenv(setting, str(tmp_path / "untrusted-cache"))
    monkeypatch.setenv("HF_HUB_OFFLINE", "0")
    monkeypatch.setenv("TRANSFORMERS_OFFLINE", "0")
    dest = tmp_path / "candidate.wav"
    instance.generate_candidate("Mature narrator", TEXT, dest)
    assert sf.info(dest).samplerate == qwen.SAMPLE_RATE
    worker = live_worker(instance)
    runtime = pack.runtime.return_value
    assert worker.argv == [
        str(runtime / "runtime/Scripts/python.exe"),
        "-I",
        "-X",
        "utf8",
        str(qwen._WORKER),
        str(runtime / "models"),
    ]
    assert worker.cwd == runtime and worker.env["HF_HUB_OFFLINE"] == "1" and worker.idle_s <= 60
    assert worker.env["TRANSFORMERS_OFFLINE"] == "1"
    assert worker.env["HF_HOME"] == str(runtime / "hf-cache")
    assert not {"HF_HUB_CACHE", "TRANSFORMERS_CACHE", "HUGGINGFACE_HUB_CACHE"} & worker.env.keys()
    for _ in range(2):
        instance.generate_candidate("Mature narrator", TEXT, dest)
    assert [op for op, _ in worker.requests] == ["load", "synthesize", "synthesize", "synthesize"]
    assert worker.requests[1][1]["description"] == "Mature narrator"
    pack.verify.assert_called_once_with(runtime, qwen.DESIGN)
    assert instance.info().device == "cuda"
    worker.running = False  # the idle watcher terminated it
    assert instance.info().device is None
    instance.generate_candidate("Mature narrator", TEXT, dest)
    assert [op for op, _ in worker.requests[-2:]] == ["load", "synthesize"]
    assert pack.verify.call_count == 2


def test_switch_to_saved_reference_closes_design_worker_and_base_reuses_stable_identity(
    engine: tuple[qwen.QwenDesignerEngine, SimpleNamespace], tmp_path: Path
) -> None:
    instance, pack = engine
    output = tmp_path / "preview.wav"
    instance.generate_candidate("Narrator", TEXT, output)
    design_worker = live_worker(instance)
    transcript = tmp_path / "words.txt"
    transcript.write_text(TEXT, encoding="utf-8")
    voice = VoiceSpec("private", reference_path=output, conditioning_path=transcript)
    passage = "Listen to the harbor bell."
    first = instance.synthesize(passage, voice, 1.0)
    instance.synthesize(passage, voice, 1.0)
    instance.synthesize(passage, VoiceSpec(voice.key, output, conditioning_path=transcript, take=1), 1.0)
    base = live_worker(instance)
    assert design_worker.closed and base is not design_worker
    assert base.requests[0] == ("load", {"model": qwen.BASE})
    verify_calls = [call.args[1] for call in pack.verify.call_args_list]
    assert verify_calls == [qwen.DESIGN, qwen.BASE]
    renders = [fields for op, fields in base.requests if op == "synthesize"]
    assert renders[0]["reference"] == str(output) and renders[0]["transcript"] == str(transcript)
    assert renders[0]["seed"] == renders[1]["seed"] != renders[2]["seed"]
    assert first.samples.shape == (2400,) and first.sample_rate == qwen.SAMPLE_RATE
    assert not Path(renders[0]["output"]).exists()
    assert instance.info().performance.last_inference_device == "cuda"


def test_qwen_uses_supplied_narrator_pair_and_refuses_incomplete_references(
    engine: tuple[qwen.QwenDesignerEngine, SimpleNamespace],
) -> None:
    instance, _ = engine
    reference, transcript = narrator_files()
    instance.synthesize(TEXT, VoiceSpec(qwen.NARRATOR), 1.0)
    assert live_worker(instance).requests[0] == ("load", {"model": qwen.BASE})
    assert live_worker(instance).requests[-1][1]["reference"] == str(reference)
    for voice in (
        VoiceSpec("unknown"),
        VoiceSpec(qwen.NARRATOR, reference_path=reference),
        VoiceSpec(qwen.NARRATOR, conditioning_path=transcript),
        VoiceSpec("missing", reference_path=Path("missing"), conditioning_path=transcript),
        VoiceSpec("missing", reference_path=reference, conditioning_path=Path("missing")),
    ):
        with pytest.raises(SynthesisError, match="saved reference and transcript"):
            instance.synthesize(TEXT, voice, 1.0)


def test_missing_runtime_and_damaged_visual_cpp_fail_before_starting_process(
    engine: tuple[qwen.QwenDesignerEngine, SimpleNamespace], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    instance, pack = engine
    runtime = pack.runtime.return_value
    output = tmp_path / "preview.wav"
    pack.runtime.return_value = None
    with pytest.raises(EngineUnavailableError, match="Install Qwen"):
        instance.generate_candidate("Narrator", TEXT, output)
    pack.runtime.return_value = runtime
    monkeypatch.setattr(
        qwen,
        "prepare_vc_runtime",
        Mock(side_effect=EngineUnavailableError("Other engine error", code="engine_runtime_damaged")),
    )
    with pytest.raises(EngineUnavailableError, match="Qwen Voice Designer runtime is damaged") as problem:
        instance.generate_candidate("Narrator", TEXT, output)
    assert problem.value.code == "engine_runtime_damaged"
    assert not output.exists() and instance._worker is None
    assert not list(tmp_path.glob("voice-design-*"))


def test_outdated_runtime_is_repairable_but_existing_worker_cannot_narrate(
    engine: tuple[qwen.QwenDesignerEngine, SimpleNamespace], tmp_path: Path
) -> None:
    instance, pack = engine
    narrator_files()
    instance.synthesize(TEXT, VoiceSpec(qwen.NARRATOR), 1.0)
    previous = live_worker(instance)
    previous_requests = list(previous.requests)
    pack.runtime.return_value = None
    pack.update_available.return_value = True
    info = instance.info()
    assert info.status == "needs_repair" and info.update_available and not instance.is_ready()
    with pytest.raises(EngineUnavailableError, match="repair it"):
        instance.synthesize(TEXT, VoiceSpec(qwen.NARRATOR), 1.0)
    assert previous.closed and previous.requests == previous_requests


@pytest.mark.parametrize("failure", ["verify-failure", "wrong-device", "gpu-memory"])
def test_first_inference_fault_releases_worker_and_does_not_replace_complete_audio(
    engine: tuple[qwen.QwenDesignerEngine, SimpleNamespace],
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    failure: str,
) -> None:
    instance, pack = engine
    opened: list[FakeWorker] = []
    original = FakeWorker.call

    def call(worker: FakeWorker, op: str, timeout: float, **fields: Any) -> dict[str, Any]:
        if failure == "wrong-device":
            return {"device": "cpu"}
        if failure == "gpu-memory" and op == "synthesize":
            Path(fields["output"]).write_bytes(b"partial")
            raise WorkerAcceleratorError("Out of memory.")
        return original(worker, op, timeout, **fields)

    def make_worker(*args: Any) -> FakeWorker:
        worker = FakeWorker(*args)
        opened.append(worker)
        return worker

    monkeypatch.setattr(FakeWorker, "call", call)
    monkeypatch.setattr(qwen, "WorkerClient", make_worker)
    if failure == "verify-failure":
        pack.verify.side_effect = EngineUnavailableError("Repair the pack.")
    dest = tmp_path / "existing.wav"
    dest.write_bytes(b"complete")
    with pytest.raises((EngineUnavailableError, WorkerError)):
        instance.generate_candidate("Narrator", TEXT, dest)
    (worker,) = opened
    assert worker.closed and instance._worker is None
    assert dest.read_bytes() == b"complete"
    assert not list(tmp_path.glob("voice-design-*"))


def test_install_update_repair_and_removal_share_worker_lifecycle(
    engine: tuple[qwen.QwenDesignerEngine, SimpleNamespace], tmp_path: Path
) -> None:
    instance, pack = engine
    instance.generate_candidate("Narrator", TEXT, tmp_path / "candidate.wav")
    previous = live_worker(instance)
    job = cast(JobContext, Mock(spec=JobContext))
    with pytest.raises(ConflictError, match="Choose"):
        instance.install(job, "wrong")
    with pytest.raises(ConflictError, match="already up to date"):
        instance.update(job)
    assert not previous.closed
    assert instance.install(job, "default") == {"ready": True}
    assert previous.closed
    assert instance.repair(job) == {"ready": True}
    pack.update_available.return_value = True
    assert instance.update(job) == {"ready": True}
    assert pack.install.call_count == 3
    instance.uninstall()
    pack.uninstall.assert_called_once_with()


def test_simultaneous_requests_finish_first_model_before_loading_next(
    engine: tuple[qwen.QwenDesignerEngine, SimpleNamespace], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    instance, _ = engine
    narrator_files()
    design_in_progress, base_called, release = threading.Event(), threading.Event(), threading.Event()
    original = FakeWorker.call

    def call(worker: FakeWorker, op: str, timeout: float, **fields: Any) -> dict[str, Any]:
        if op == "synthesize" and "description" in fields:
            design_in_progress.set()
            assert release.wait(10)
        return original(worker, op, timeout, **fields)

    def narrate() -> None:
        base_called.set()
        instance.synthesize(TEXT, VoiceSpec(qwen.NARRATOR), 1.0)

    monkeypatch.setattr(FakeWorker, "call", call)
    with ThreadPoolExecutor(max_workers=2) as threads:
        generation = threads.submit(instance.generate_candidate, "Narrator", TEXT, tmp_path / "candidate.wav")
        assert design_in_progress.wait(10)
        design = live_worker(instance)
        narration = threads.submit(narrate)
        try:
            assert base_called.wait(10) and not narration.done() and not design.closed
        finally:
            release.set()
        generation.result(timeout=10)
        narration.result(timeout=10)
    assert design.closed and live_worker(instance).requests[0] == ("load", {"model": qwen.BASE})
