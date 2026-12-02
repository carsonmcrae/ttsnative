# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Qualify the isolated Kokoro CUDA worker's startup and protocol.
Scope: Provider selection, executed kernels, generated audio and private protocol errors.
Does NOT belong: Downloading a runtime or benchmarking a hardware device.
"""

from __future__ import annotations

import io
import json
import sys
from contextlib import nullcontext
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import Mock

import numpy as np
import pytest

from ltts.engines import kokoro_cuda_worker as worker
from ltts.engines.base import AudioClip, VoiceSpec
from ltts.engines.kokoro_cuda import CPU, CUDA
from ltts.engines.kokoro_cuda_pins import ONNX_VERSION


def install_fixture(runtime: Path, monkeypatch: pytest.MonkeyPatch, providers: list[str], kernels: list[str]) -> Mock:
    session = Mock()
    session.get_providers.return_value = providers

    def create_session(model: str, *, sess_options: Any, providers: list[str]) -> Mock:
        assert model == "fixture.onnx" and providers == [CUDA, CPU]
        assert sess_options.enable_profiling and sess_options.log_severity_level == 3
        profile = Path(sess_options.profile_file_prefix).with_suffix(".json")
        profile.write_text(json.dumps([{"args": {"provider": kernel}} for kernel in kernels]))
        session.end_profiling.return_value = str(profile)
        return session

    runtime_module = SimpleNamespace(
        __file__=str(runtime / "onnxruntime" / "__init__.py"),
        __version__=ONNX_VERSION,
        preload_dlls=Mock(),
        SessionOptions=SimpleNamespace,
        InferenceSession=create_session,
    )
    model_factory = Mock()
    model_factory.from_session.return_value.get_voices.return_value = ["bf_emma", "af_heart"]
    monkeypatch.setattr(worker, "onnxruntime", lambda: runtime_module)
    monkeypatch.setattr(worker, "sys", SimpleNamespace(path=list(sys.path)))
    monkeypatch.setitem(sys.modules, "kokoro_onnx", SimpleNamespace(Kokoro=model_factory))
    return session


@pytest.mark.parametrize("origin,version", [(None, ONNX_VERSION), ("other", ONNX_VERSION), ("runtime", "old")])
def test_worker_refuses_an_unverified_runtime(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, origin: str | None, version: str
) -> None:
    runtime = tmp_path / "runtime"
    module = SimpleNamespace(__file__=str(tmp_path / origin) if origin else None, __version__=version)
    monkeypatch.setattr(worker, "sys", SimpleNamespace(path=[]))
    monkeypatch.setattr(worker, "onnxruntime", lambda: module)
    with pytest.raises(RuntimeError, match="unexpected runtime"):
        worker.CudaWorker(runtime).load({})


@pytest.mark.parametrize(
    ("providers", "kernels", "failure"),
    [([CPU], [], "did not initialize"), ([CUDA, CPU], [CPU], "no CUDA kernels")],
)
def test_provider_is_qualified_by_execution(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, providers: list[str], kernels: list[str], failure: str
) -> None:
    session = install_fixture(tmp_path, monkeypatch, providers, kernels)
    monkeypatch.setattr(worker, "render_kokoro", Mock())
    with pytest.raises(RuntimeError, match=failure):
        worker.CudaWorker(tmp_path).load({"model": "fixture.onnx", "voices": "fixture.bin"})
    session.end_profiling.assert_called_once()


def test_worker_saves_qualified_audio_and_timing(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    session = install_fixture(tmp_path, monkeypatch, [CUDA, CPU], [CUDA, CPU, CUDA])
    samples = np.array([0.2, -0.1], dtype=np.float32)
    render = Mock(return_value=AudioClip(samples, 24_000, ((0, 2),)))
    monkeypatch.setattr(worker, "render_kokoro", render)
    engine = worker.CudaWorker(tmp_path)
    assert engine.load({"model": "fixture.onnx", "voices": "fixture.bin"}) == {"provider": CUDA, "cudaKernels": 2}
    session.disable_fallback.assert_called_once()
    output = tmp_path / "out.npy"
    request = dict(key="blend", language="en-gb", blend=[["bf_emma", 1.0]], text="Hello.", pace=1.1, output=str(output))
    assert engine.synthesize(request) == {"sampleRate": 24_000, "wordTimes": ((0, 2),)}
    assert render.call_args.args[1:] == (
        ["af_heart", "bf_emma"],
        "Hello.",
        VoiceSpec("blend", language_code="en-gb", blend=(("bf_emma", 1.0),)),
        1.1,
    )
    np.testing.assert_array_equal(np.load(output, allow_pickle=False), samples)
    with pytest.raises(FileExistsError):
        engine.synthesize(request)


@pytest.mark.parametrize("shutdown", [True, False])
def test_protocol_reports_only_exception_type_and_exits_on_shutdown_or_eof(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, shutdown: bool
) -> None:
    protocol = io.StringIO()
    requests = [{"id": 1, "op": "load"}, {"id": 2, "op": "synthesize"}]
    if shutdown:
        requests += [{"id": 3, "op": "shutdown"}, {"id": 4, "op": "synthesize"}]
    stdin = io.StringIO("".join(json.dumps(request) + "\n" for request in requests))
    monkeypatch.setattr(
        worker, "sys", SimpleNamespace(argv=["worker", str(tmp_path)], stdin=stdin, stderr=io.StringIO())
    )
    monkeypatch.setattr(
        worker, "os", SimpleNamespace(fdopen=lambda *_a, **_kw: nullcontext(protocol), dup=Mock(), dup2=Mock())
    )
    monkeypatch.setattr(worker.CudaWorker, "load", Mock(return_value={"provider": CUDA}))
    monkeypatch.setattr(worker.CudaWorker, "synthesize", Mock(side_effect=ValueError("private document")))
    worker.main()
    assert [json.loads(line) for line in protocol.getvalue().splitlines()] == [
        {"id": 1, "ok": True, "provider": CUDA},
        {"id": 2, "ok": False, "error": "ValueError"},
    ]
