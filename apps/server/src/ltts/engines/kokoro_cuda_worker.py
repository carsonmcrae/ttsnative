# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Run Kokoro inference in the isolated CUDA worker.
Scope: Worker startup, actual provider verification and request handling.
Does NOT belong: Runtime installation or server fallback policy.

Isolated ONNX Runtime subprocess. Only locally verified models and CUDA/CPU providers are used."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

import numpy as np

from ltts.engines.base import VoiceSpec
from ltts.engines.kokoro import render_kokoro
from ltts.engines.kokoro_cuda import CPU, CUDA
from ltts.engines.kokoro_cuda_pins import ONNX_VERSION
from ltts.engines.kokoro_model import KokoroModel
from ltts.onnx import onnxruntime

_PROBE_TEXT = "The lighthouse keeper climbed the stairs."


class CudaWorker:
    def __init__(self, runtime: Path):
        self._runtime = runtime
        self._model: Any = None
        self._voices: list[str] = []

    def load(self, request: dict[str, Any]) -> dict[str, Any]:
        sys.path.insert(0, str(self._runtime))
        ort = onnxruntime()
        origin = ort.__file__
        if origin is None or not Path(origin).is_relative_to(self._runtime) or ort.__version__ != ONNX_VERSION:
            raise RuntimeError("CUDA worker loaded an unexpected runtime")
        ort.preload_dlls(cuda=True, cudnn=True, directory="")

        with TemporaryDirectory(prefix="kokoro-cuda-profile-") as temporary:
            options = ort.SessionOptions()
            options.enable_profiling = True
            options.log_severity_level = 3
            options.profile_file_prefix = str(Path(temporary) / "cuda")
            session = ort.InferenceSession(request["model"], sess_options=options, providers=[CUDA, CPU])
            try:
                if session.get_providers()[0] != CUDA:
                    raise RuntimeError("ONNX Runtime did not initialize CUDA")
                session.disable_fallback()
                model = KokoroModel(session, request["voices"])
                voices = sorted(model.get_voices())
                render_kokoro(model, voices, _PROBE_TEXT, VoiceSpec("af_heart"), 1.0)
            finally:
                profile_path = Path(session.end_profiling())
            events = json.loads(profile_path.read_text(encoding="utf-8"))
            kernels = sum(event.get("args", {}).get("provider") == CUDA for event in events)
        if not kernels:
            raise RuntimeError("Kokoro executed no CUDA kernels")
        self._model, self._voices = model, voices
        return {"provider": CUDA, "cudaKernels": kernels}

    def synthesize(self, request: dict[str, Any]) -> dict[str, Any]:
        voice = VoiceSpec(
            request["key"],
            language_code=request["language"],
            blend=tuple((key, weight) for key, weight in request["blend"]),
        )
        clip = render_kokoro(self._model, self._voices, request["text"], voice, request["pace"])
        with Path(request["output"]).open("xb") as handle:
            np.save(handle, clip.samples, allow_pickle=False)
        return {"sampleRate": clip.sample_rate, "wordTimes": clip.word_times}


def main() -> None:
    worker = CudaWorker(Path(sys.argv[1]))
    operations = {"load": worker.load, "synthesize": worker.synthesize}
    # Native diagnostics and library output must never share the request channel or escape to logs.
    with os.fdopen(os.dup(1), "w", encoding="utf-8", buffering=1) as protocol:
        os.dup2(2, 1)
        sys.stdout = sys.stderr
        for line in sys.stdin:
            request = json.loads(line)
            if request["op"] == "shutdown":
                return
            try:
                result = operations[request["op"]](request)
            except Exception as exc:  # noqa: BLE001 - the process boundary never returns raw exception text
                reply = {"id": request["id"], "ok": False, "error": type(exc).__name__}
            else:
                reply = {"id": request["id"], "ok": True, **result}
            protocol.write(json.dumps(reply) + "\n")


if __name__ == "__main__":
    main()
