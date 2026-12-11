# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Check the standalone Qwen worker protocol without a GPU or model download.

Scope: Offline loader flags, checkpoint selection, audio validation, saved-reference conditioning
and privacy-safe replies.
Does NOT belong: Real-model acceptance, downloads, saved voice storage, or API authorization.
"""

from __future__ import annotations

import io
import json
import os
import runpy
import sys
from contextlib import nullcontext
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import numpy as np
import pytest
import soundfile as sf

from ltts.engines import qwen_designer_worker as runtime

RATE = runtime.SAMPLE_RATE
TEXT = "The train should be here by now."
DESCRIPTION = "A warm, steady narrator."
WAVE = np.full(RATE // 2, 0.2, dtype=np.float32)


@pytest.fixture
def models(tmp_path: Path) -> Path:
    for kind in (runtime.DESIGN, runtime.BASE):
        (tmp_path / kind).mkdir()
    return tmp_path


@pytest.fixture
def backend(monkeypatch: pytest.MonkeyPatch) -> SimpleNamespace:
    model = SimpleNamespace(
        device=SimpleNamespace(type="cuda", index=0),
        create_voice_clone_prompt=Mock(return_value=["cached prompt"]),
        generate_voice_design=Mock(return_value=([WAVE], RATE)),
        generate_voice_clone=Mock(return_value=([WAVE], RATE)),
    )
    loader = Mock(return_value=model)
    cuda = SimpleNamespace(
        is_available=Mock(return_value=True),
        is_bf16_supported=Mock(return_value=True),
        device_count=Mock(return_value=1),
        get_device_properties=Mock(return_value=SimpleNamespace(major=8, minor=6, total_memory=10 * 2**30)),
        device=Mock(side_effect=lambda _index: nullcontext()),
        set_device=Mock(),
    )
    torch = SimpleNamespace(cuda=cuda, bfloat16=object(), inference_mode=nullcontext, manual_seed=Mock())
    monkeypatch.setitem(sys.modules, "torch", torch)
    monkeypatch.setitem(sys.modules, "qwen_tts", SimpleNamespace(Qwen3TTSModel=SimpleNamespace(from_pretrained=loader)))
    return SimpleNamespace(model=model, loader=loader, torch=torch)


def test_qwen_loads_verified_local_checkpoint_once_and_writes_a_valid_candidate(
    models: Path, backend: SimpleNamespace
) -> None:
    worker = runtime.Worker(models)
    assert worker.load({"model": runtime.DESIGN}) == {"device": "cuda"}
    backend.torch.cuda.is_bf16_supported.assert_called_once_with(including_emulation=False)
    backend.torch.cuda.set_device.assert_called_once_with(0)
    backend.loader.assert_called_once_with(
        str(models / runtime.DESIGN),
        device_map="cuda:0",
        dtype=backend.torch.bfloat16,
        attn_implementation="sdpa",
        local_files_only=True,
        use_safetensors=True,
        trust_remote_code=False,
    )
    with pytest.raises(ValueError, match="One valid local"):
        worker.load({"model": runtime.BASE})

    output = models / "candidate.wav"
    assert worker.synthesize({"text": TEXT, "description": DESCRIPTION, "output": str(output)}) == {}
    backend.model.generate_voice_design.assert_called_once_with(text=TEXT, language="English", instruct=DESCRIPTION)
    info = sf.info(output)
    assert (info.channels, info.samplerate, info.subtype) == (1, RATE, "PCM_16")
    assert info.frames == len(WAVE)


@pytest.mark.parametrize(("cuda", "native"), [(False, True), (True, False)])
def test_qwen_loader_needs_cuda_and_native_bfloat16(
    models: Path, backend: SimpleNamespace, cuda: bool, native: bool
) -> None:
    backend.torch.cuda.is_available.return_value = cuda
    backend.torch.cuda.is_bf16_supported.return_value = native
    with pytest.raises(RuntimeError, match="native bfloat16"):
        runtime.Worker(models).load({"model": runtime.BASE})
    backend.loader.assert_not_called()


def test_runtime_skips_older_small_and_non_native_devices_before_loading_later_cuda_ordinal(
    models: Path, backend: SimpleNamespace
) -> None:
    gpu = backend.torch.cuda
    gpu.device_count.return_value = 4
    gpu.get_device_properties.side_effect = [
        SimpleNamespace(major=7, minor=5, total_memory=12 * 2**30),
        SimpleNamespace(major=8, minor=6, total_memory=4 * 2**30),
        SimpleNamespace(major=8, minor=6, total_memory=12 * 2**30),
        SimpleNamespace(major=8, minor=6, total_memory=8 * 2**30),
    ]
    gpu.is_bf16_supported.side_effect = [False, True]
    backend.model.device.index = 3
    assert runtime.Worker(models).load({"model": runtime.BASE}) == {"device": "cuda"}
    gpu.set_device.assert_called_once_with(3)
    assert [call.args[0] for call in gpu.device.call_args_list] == [2, 3]
    assert backend.loader.call_args.kwargs["device_map"] == "cuda:3"


def test_worker_rejects_model_loaded_on_a_different_cuda_device(models: Path, backend: SimpleNamespace) -> None:
    backend.model.device.index = 1
    with pytest.raises(RuntimeError, match="did not initialize on the GPU"):
        runtime.Worker(models).load({"model": runtime.BASE})


def test_worker_refuses_unloaded_missing_nonlocal_or_wrong_device_models(
    models: Path, backend: SimpleNamespace
) -> None:
    worker = runtime.Worker(models)
    with pytest.raises(RuntimeError, match="Load the local"):
        worker.synthesize({})
    with pytest.raises(ValueError, match="One valid local"):
        worker.load({"model": "remote/repo"})
    with pytest.raises(FileNotFoundError, match="checkpoint is unavailable"):
        runtime.Worker(models / "missing").load({"model": runtime.BASE})
    backend.model.device.type = "cpu"
    with pytest.raises(RuntimeError, match="did not initialize on the GPU"):
        worker.load({"model": runtime.BASE})


def test_base_reuses_saved_voice_prompt_and_refreshes_after_reference_metadata_changes(
    models: Path, backend: SimpleNamespace
) -> None:
    worker = runtime.Worker(models)
    worker.load({"model": runtime.BASE})
    reference = models / "reference.wav"
    transcript = models / "words.txt"
    output = models / "render.wav"
    sf.write(reference, WAVE, RATE, subtype="PCM_16")
    transcript.write_text("  " + TEXT + "\n", encoding="utf-8")
    request = {"reference": str(reference), "transcript": str(transcript), "output": str(output), "seed": 101}
    worker.synthesize({**request, "text": "Can you hear the bell?"})
    worker.synthesize({**request, "text": "It sounds close."})
    backend.model.create_voice_clone_prompt.assert_called_once()
    conditioning = backend.model.create_voice_clone_prompt.call_args.kwargs
    assert conditioning["ref_text"] == TEXT
    assert np.allclose(WAVE, conditioning["ref_audio"][0], atol=0.0001) and conditioning["ref_audio"][1] == RATE
    backend.model.generate_voice_clone.assert_called_with(
        text="It sounds close.", language="English", voice_clone_prompt=["cached prompt"]
    )
    backend.torch.manual_seed.assert_called_with(101)
    assert sf.info(output).samplerate == RATE

    previous = transcript.stat()
    transcript.write_text("This reference now has a different transcript.", encoding="utf-8")
    os.utime(transcript, ns=(previous.st_atime_ns, previous.st_mtime_ns + 1_000_000_000))
    worker.synthesize({**request, "text": "Still the same speaker."})
    assert backend.model.create_voice_clone_prompt.call_count == 2


@pytest.mark.parametrize(
    ("wave", "rate", "text"),
    [(np.column_stack((WAVE, WAVE)), RATE, TEXT), (WAVE, 16000, TEXT), (WAVE[:0], RATE, TEXT), (WAVE, RATE, " ")],
)
def test_base_rejects_an_incomplete_or_invalid_reference(
    models: Path, backend: SimpleNamespace, wave: np.ndarray, rate: int, text: str
) -> None:
    worker = runtime.Worker(models)
    worker.load({"model": runtime.BASE})
    reference, transcript = models / "sample.wav", models / "sample.txt"
    sf.write(reference, wave, rate)
    transcript.write_text(text, encoding="utf-8")
    with pytest.raises(ValueError, match="needs a mono reference"):
        worker._condition(reference, transcript)
    backend.model.create_voice_clone_prompt.assert_not_called()


@pytest.mark.parametrize(
    ("wave", "rate", "message"),
    [
        (WAVE, 22050, "Invalid"),
        (WAVE.reshape(-1, 1), RATE, "Invalid"),
        (WAVE[:0], RATE, "Invalid"),
        (np.array([float("nan")]), RATE, "Invalid"),
        (WAVE * 0, RATE, "silent"),
    ],
)
def test_worker_rejects_invalid_model_audio(models: Path, wave: np.ndarray, rate: int, message: str) -> None:
    output = models / "invalid.wav"
    with pytest.raises(ValueError, match=message):
        runtime._audio(output, wave, rate)
    assert not output.exists()


def test_protocol_reports_only_safe_error_class_and_accelerator_signal(models: Path, backend: SimpleNamespace) -> None:
    secret = "PRIVATE reference and prompt contents"
    oom = type("OutOfMemoryError", (RuntimeError,), {"__module__": "torch"})
    backend.model.generate_voice_design.side_effect = oom(secret)
    requests = [
        {"op": "load", "id": 1, "model": runtime.DESIGN},
        {"op": "synthesize", "id": 2, "text": TEXT, "description": secret},
        {"op": "unknown", "id": 3},
        {"op": "shutdown"},
        {"op": "load", "id": 4, "model": runtime.BASE},
    ]
    out = io.StringIO()
    input_lines = io.StringIO("\n".join(map(json.dumps, requests)))
    runtime.serve(models, input_lines, out)
    assert secret not in out.getvalue()
    assert [json.loads(line) for line in out.getvalue().splitlines()] == [
        {"id": 1, "ok": True, "device": "cuda"},
        {"id": 2, "ok": False, "error": "RuntimeError", "acceleratorMemory": True},
        {"id": 3, "ok": False, "error": "KeyError"},
    ]
    runtime.serve(models, io.StringIO(""), io.StringIO())


@pytest.mark.parametrize("load_dlls", [True, False])
def test_entry_point_keeps_protocol_handle_and_forces_offline_before_loading_model(
    models: Path, backend: SimpleNamespace, monkeypatch: pytest.MonkeyPatch, load_dlls: bool
) -> None:
    out = io.StringIO()
    dup, redirect, load = Mock(return_value=99), Mock(), Mock()
    for setting in ("HF_HUB_OFFLINE", "TRANSFORMERS_OFFLINE", "HF_HUB_DISABLE_TELEMETRY"):
        monkeypatch.setenv(setting, "0")
    if load_dlls:
        monkeypatch.setenv("LTTS_VC_RUNTIME_DIR", str(models))
    else:
        monkeypatch.delenv("LTTS_VC_RUNTIME_DIR", raising=False)
    with monkeypatch.context() as worker_process:
        worker_process.setattr(sys, "argv", ["worker", str(models)])
        worker_process.setattr(sys, "stdin", io.StringIO('{"id": 1, "op": "load", "model": "Base"}\n'))
        worker_process.setattr(os, "dup", dup)
        worker_process.setattr(os, "dup2", redirect)
        worker_process.setattr(os, "fdopen", lambda *args, **kwargs: nullcontext(out))
        worker_process.setattr(runtime.ctypes, "CDLL", load)
        runpy.run_path(runtime.__file__, run_name="__main__")

    dup.assert_called_once_with(1)
    redirect.assert_called_once_with(2, 1)
    assert os.environ["HF_HUB_OFFLINE"] == os.environ["TRANSFORMERS_OFFLINE"] == "1"
    assert os.environ["HF_HUB_DISABLE_TELEMETRY"] == "1"
    expected = ["vcruntime140_1.dll", "msvcp140.dll", "msvcp140_1.dll", "msvcp140_atomic_wait.dll"] if load_dlls else []
    assert [Path(call.args[0]).name for call in load.call_args_list] == expected
    assert json.loads(out.getvalue()) == {"id": 1, "ok": True, "device": "cuda"}


def test_install_probe_selects_a_device_offline_without_loading_a_model(
    backend: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(sys, "argv", ["worker", "--probe"])
    monkeypatch.delenv("LTTS_VC_RUNTIME_DIR", raising=False)
    for key in ("HF_HUB_OFFLINE", "TRANSFORMERS_OFFLINE", "HF_HUB_DISABLE_TELEMETRY"):
        monkeypatch.setenv(key, "0")
    runpy.run_path(runtime.__file__, run_name="__main__")
    assert all(os.environ[key] == "1" for key in ("HF_HUB_OFFLINE", "TRANSFORMERS_OFFLINE", "HF_HUB_DISABLE_TELEMETRY"))
    backend.torch.cuda.is_bf16_supported.assert_called_once_with(including_emulation=False)
    backend.loader.assert_not_called()
