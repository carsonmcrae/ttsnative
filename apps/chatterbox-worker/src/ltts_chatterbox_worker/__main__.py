# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: JSON-lines worker that loads Chatterbox Turbo once and synthesises on request.

Scope: Ops ``load`` (pick cuda/mps/cpu and load verified local weights), ``synthesize`` (optional
reference recording or saved studio conditioning with an optional style prompt and fine-tuned
adapter, the last few kept loaded, plus optional sampling settings and seed), the studio ops
``measure``, ``build``, ``style`` and ``audition`` (see ``studio.py``), the fine-tuning ops
``tune_start``, ``tune_epoch``, ``tune_save`` and ``tune_stop`` (see ``tuning.py``), ``ping`` and
``shutdown``. Replies go to a private duplicate of the original stdout; everything libraries print
goes to stderr. Network access to model hubs is disabled via offline mode before any ML library is
imported.
Does NOT belong: Downloads, validation of user input or file management (the server owns those).
"""

from __future__ import annotations

import contextlib
import json
import os
import sys
from collections import OrderedDict
from copy import copy
from pathlib import Path
from typing import Any

from ltts_chatterbox_worker import prompt_guard, studio, tuning
from ltts_chatterbox_worker.compat import VC_RUNTIME_DIR_ENV, install_pkg_resources_shim, preload_vc_runtime
from ltts_chatterbox_worker.diagnostics import failure_details

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
os.environ["TOKENIZERS_PARALLELISM"] = "false"
# Perth (Chatterbox's watermarker) imports pkg_resources, which setuptools 81+ no longer ships.
install_pkg_resources_shim()
# Before anything imports PyTorch: it needs the Visual C++ runtime, which the desktop app ships and names.
VC_RUNTIME_LOADED = preload_vc_runtime(os.environ.get(VC_RUNTIME_DIR_ENV))
LOADED_VOICES = 8  # prepared voices (with their styles) kept ready for sentence switches
VoiceKey = tuple[str, tuple[tuple[str, int, int, int, int], ...]]


def _voice_key(source: str, path: str, style: str | None) -> VoiceKey | None:
    """Keep rebuilt files and distinct voice/style pairs from sharing stale conditioning."""
    stamps = []
    for item in (path, style) if style else (path,):
        try:
            info = Path(item).stat()
        except OSError:
            # Never serve an earlier copy when an input has disappeared or is inaccessible.
            return None
        stamps.append((item, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns))
    return source, tuple(stamps)


class Worker:
    def __init__(self) -> None:
        self.model: Any = None
        self.device = "cpu"
        self.default_conds: Any = None
        self.loaded: OrderedDict[VoiceKey, Any] = OrderedDict()
        self.adapters = tuning.Adapters()  # the fine-tuned adapter merged into the model, if any
        self.tuning: tuning.Tuning | None = None

    def load(self, request: dict[str, Any]) -> dict[str, Any]:
        import torch

        wanted = request.get("device", "auto")
        cuda = wanted in ("auto", "cuda") and torch.version.cuda is not None and torch.cuda.is_available()
        if wanted == "cuda" and not cuda:
            raise RuntimeError("The requested NVIDIA CUDA device is unavailable.")
        if cuda:
            self.device = "cuda"
        elif wanted in ("auto", "mps") and getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
            self.device = "mps"
        else:
            self.device = "cpu"
        from chatterbox.tts_turbo import ChatterboxTurboTTS

        self.model = ChatterboxTurboTTS.from_local(request["modelDir"], self.device)
        self.default_conds = self.model.conds
        self.loaded.clear()  # conditionings belong to the loaded model and device
        self.adapters, self.tuning = tuning.Adapters(), None
        return {"device": self.device, "torch": torch.__version__, "sampleRate": self.model.sr}

    def _loaded(self) -> Any:
        if self.model is None:
            raise RuntimeError("model not loaded")
        return self.model

    def _render_model(self, request: dict[str, Any]) -> Any:
        """Share the weights, never the active voice setting, across renders."""
        model = copy(self._loaded())
        conditioning, reference = request.get("conditioning"), request.get("reference")
        if not conditioning and not reference:
            model.conds = self.default_conds
            return model

        path = conditioning or reference
        style = request.get("style") if conditioning else None
        source = "studio" if conditioning else "reference"
        key = _voice_key(source, path, style)
        if key is not None and key in self.loaded:
            model.conds = self.loaded[key]
            self.loaded.move_to_end(key)
        else:
            if conditioning:
                model.conds = studio.load_conditioning(path, self.device, style)
            else:
                model.prepare_conditionals(path)
            if key is not None and key == _voice_key(source, path, style):
                self.loaded[key] = model.conds
                while len(self.loaded) > LOADED_VOICES:
                    self.loaded.popitem(last=False)
        return prompt_guard.checked_model(model)

    def _adapter(self, request: dict[str, Any]) -> contextlib.AbstractContextManager[None]:
        """Apply the request's fine-tuned adapter (only a built voice has one), or none."""
        path = request.get("adapter") if request.get("conditioning") else None
        strength = float(request.get("adapterStrength", 1.0))
        if self.tuning is not None:
            return self.tuning.serving(path, strength)  # the model's weights must stay as they are while training
        self.adapters.use(self._loaded(), path, strength)
        return contextlib.nullcontext()

    def synthesize(self, request: dict[str, Any]) -> dict[str, Any]:
        import soundfile as sf

        model = self._render_model(request)
        seed = request.get("seed")
        with self._adapter(request):
            try:
                samples = studio.generate(
                    model, request["text"], studio.sampling(request), None if seed is None else int(seed)
                )
            except prompt_guard.CopiedSpeechError:
                return {"copiedSpeech": True}
        sf.write(request["output"], samples, self.model.sr, subtype="FLOAT")
        return {"output": request["output"], "sampleRate": self.model.sr}

    def measure(self, request: dict[str, Any]) -> dict[str, Any]:
        return {"takes": studio.measure(self._loaded(), request["paths"])}

    def build(self, request: dict[str, Any]) -> dict[str, Any]:
        model = self._loaded()
        studio.build(model, request["prompt"], request["output"], request.get("speakerEmb"), request.get("xvector"))
        self.loaded.clear()
        return {"output": request["output"]}

    def style(self, request: dict[str, Any]) -> dict[str, Any]:
        seconds = studio.build_style(self._loaded(), request["prompts"], request["output"])
        self.loaded.clear()  # a rebuilt style file must be read again
        return {"output": request["output"], "seconds": seconds}

    def audition(self, request: dict[str, Any]) -> dict[str, Any]:
        with self._adapter(request):
            scores = studio.audition(prompt_guard.checked_model(self._loaded()), request)
        return {"scores": scores, "sampleRate": self.model.sr}

    def tune_start(self, request: dict[str, Any]) -> dict[str, Any]:
        model = self._loaded()
        self.tune_stop(request)
        self.adapters.use(model, None)  # train on the original weights
        self.tuning = tuning.Tuning(model, request)
        return self.tuning.summary()

    def _tuning(self) -> tuning.Tuning:
        if self.tuning is None:
            raise RuntimeError("no fine-tuning in progress")
        return self.tuning

    def tune_epoch(self, _: dict[str, Any]) -> dict[str, Any]:
        return self._tuning().run_epoch()

    def tune_save(self, request: dict[str, Any]) -> dict[str, Any]:
        return self._tuning().save(request["output"])

    def tune_stop(self, _: dict[str, Any]) -> dict[str, Any]:
        if self.tuning is not None:
            self.tuning.close()
            self.tuning = None
        return {}

    def ping(self, _: dict[str, Any]) -> dict[str, Any]:
        return {"device": self.device, "loaded": self.model is not None}


def main() -> None:
    protocol = os.fdopen(os.dup(1), "w", encoding="utf-8", buffering=1)
    os.dup2(2, 1)
    sys.stdout = sys.stderr
    if VC_RUNTIME_LOADED:
        sys.stderr.write(f"visual c++ runtime loaded from the app: {', '.join(VC_RUNTIME_LOADED)}\n")
    worker = Worker()
    handlers = {
        "load": worker.load,
        "synthesize": worker.synthesize,
        "measure": worker.measure,
        "build": worker.build,
        "style": worker.style,
        "audition": worker.audition,
        "tune_start": worker.tune_start,
        "tune_epoch": worker.tune_epoch,
        "tune_save": worker.tune_save,
        "tune_stop": worker.tune_stop,
        "ping": worker.ping,
    }
    for line in sys.stdin:
        if not line.strip():
            continue
        request = json.loads(line)
        if request.get("op") == "shutdown":
            break
        try:
            reply = {"id": request.get("id"), "ok": True, **handlers[request["op"]](request)}
        # Any failure is reported to the server, which maps it to a user-facing error.
        except Exception as exc:  # noqa: BLE001
            reply = {"id": request.get("id"), "ok": False, **failure_details(exc, cuda=worker.device == "cuda")}
        protocol.write(json.dumps(reply) + "\n")


if __name__ == "__main__":
    main()
