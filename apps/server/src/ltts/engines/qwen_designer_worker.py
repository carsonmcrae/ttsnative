# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Run local Qwen synthesis in the optional CUDA runtime.

Scope: Load one pinned local checkpoint, generate synthetic voice references, or narrate with a
reference and its transcript. Communicate through private JSON lines and write validated mono WAV.
Does NOT belong: Dependency or model installation, profile storage, or public API validation.
"""

from __future__ import annotations

import builtins
import ctypes
import importlib
import json
import os
import sys
from pathlib import Path
from typing import Any, TextIO

SAMPLE_RATE = 24000
LANGUAGE = "English"
DESIGN = "VoiceDesign"
BASE = "Base"
# This module exists in the separately pinned Voice Designer runtime, outside the host Python environment.
_QWEN_PACKAGE = "qwen_tts"
MIN_COMPUTE_CAPABILITY = (8, 0)
MIN_VRAM_MIB = 5120


def _offline() -> None:
    os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1")
    if directory := os.environ.get("LTTS_VC_RUNTIME_DIR"):
        # An external Python launched by a Store app cannot load DLLs from the package directory.
        # The host supplies a verified copy in the pack's user-writable folder.
        for name in ("vcruntime140_1.dll", "msvcp140.dll", "msvcp140_1.dll", "msvcp140_atomic_wait.dll"):
            ctypes.CDLL(str(Path(directory) / name))


def _audio(path: Path, samples: Any, rate: int) -> None:
    np = importlib.import_module("numpy")
    sf = importlib.import_module("soundfile")
    wave = np.asarray(samples, dtype=np.float32)
    if rate != SAMPLE_RATE or wave.ndim != 1 or not wave.size or not np.isfinite(wave).all():
        raise ValueError("Invalid voice engine audio.")
    if np.max(np.abs(wave)) < 0.005:
        raise ValueError("The voice engine returned silent audio.")
    sf.write(path, wave, rate, subtype="PCM_16")


def select_cuda_device(torch: Any) -> int:
    """Pick a compatible ordinal from the devices this CUDA process can actually see."""
    if torch.cuda.is_available():
        for index in range(torch.cuda.device_count()):
            gpu = torch.cuda.get_device_properties(index)
            if (gpu.major, gpu.minor) < MIN_COMPUTE_CAPABILITY or gpu.total_memory < MIN_VRAM_MIB * 2**20:
                continue
            with torch.cuda.device(index):
                if torch.cuda.is_bf16_supported(including_emulation=False):
                    return index
    raise RuntimeError("No visible CUDA device has native bfloat16 and at least 5 GB of VRAM.")


class Worker:
    def __init__(self, models: Path):
        self.models = models
        self.model: Any = None
        self.torch: Any = None
        self.mode: str | None = None
        self._prompt_key: tuple[Path, int, Path, int] | None = None
        self._prompt: Any = None

    def load(self, request: dict[str, Any]) -> dict[str, str]:
        mode = request["model"]
        if self.model is not None or mode not in (DESIGN, BASE):
            raise ValueError("One valid local Qwen model may be loaded per worker.")
        folder = self.models / mode
        if not folder.is_dir():
            raise FileNotFoundError("The local voice checkpoint is unavailable.")
        torch = importlib.import_module("torch")
        index = select_cuda_device(torch)
        torch.cuda.set_device(index)
        self.torch = torch
        model = importlib.import_module(_QWEN_PACKAGE).Qwen3TTSModel.from_pretrained(
            str(folder),
            device_map=f"cuda:{index}",
            dtype=torch.bfloat16,
            attn_implementation="sdpa",
            local_files_only=True,
            use_safetensors=True,
            trust_remote_code=False,
        )
        if model.device.type != "cuda" or model.device.index != index:
            raise RuntimeError("The voice checkpoint did not initialize on the GPU.")
        self.model, self.mode = model, mode
        return {"device": "cuda"}

    def _condition(self, reference: Path, transcript: Path) -> Any:
        key = (reference, reference.stat().st_mtime_ns, transcript, transcript.stat().st_mtime_ns)
        if key != self._prompt_key:
            sf = importlib.import_module("soundfile")
            audio, rate = sf.read(reference, dtype="float32")
            text = transcript.read_text(encoding="utf-8").strip()
            if audio.ndim != 1 or rate != SAMPLE_RATE or not audio.size or not text:
                raise ValueError("The saved voice needs a mono reference and its transcript.")
            self._prompt = self.model.create_voice_clone_prompt(ref_audio=(audio, rate), ref_text=text)
            self._prompt_key = key
        return self._prompt

    def synthesize(self, request: dict[str, Any]) -> dict[str, Any]:
        if self.model is None:
            raise RuntimeError("Load the local voice model first.")
        text = request["text"]
        with self.torch.inference_mode():
            if self.mode == DESIGN:
                audio, rate = self.model.generate_voice_design(
                    text=text, language=LANGUAGE, instruct=request["description"]
                )
            else:
                prompt = self._condition(Path(request["reference"]), Path(request["transcript"]))
                self.torch.manual_seed(request["seed"])
                audio, rate = self.model.generate_voice_clone(text=text, language=LANGUAGE, voice_clone_prompt=prompt)
        _audio(Path(request["output"]), audio[0], rate)
        return {}


def serve(models: Path, requests: TextIO, replies: TextIO) -> None:
    worker = Worker(models)
    operations = {"load": worker.load, "synthesize": worker.synthesize}
    for line in requests:
        request = json.loads(line)
        operation = request.get("op")
        if operation == "shutdown":
            return
        try:
            reply = {"id": request["id"], "ok": True, **operations[operation](request)}
        except Exception as exc:  # noqa: BLE001
            # Keep third-party exception messages, private request values and paths out of the protocol.
            error = next(base.__name__ for base in type(exc).__mro__ if getattr(builtins, base.__name__, None) is base)
            reply = {"id": request["id"], "ok": False, "error": error}
            if type(exc).__module__ == "torch" and type(exc).__name__ == "OutOfMemoryError":
                reply["acceleratorMemory"] = True
        replies.write(json.dumps(reply) + "\n")
        replies.flush()


def main() -> None:
    if sys.argv[1] == "--probe":
        _offline()
        torch = importlib.import_module("torch")
        importlib.import_module(_QWEN_PACKAGE)
        select_cuda_device(torch)
        return
    # Keep the original stdout handle for protocol replies. Third-party native and Python output
    # goes to stderr, which the host discards because it could contain a private prompt or filename.
    with os.fdopen(os.dup(1), "w", encoding="utf-8") as replies:
        os.dup2(2, 1)
        _offline()
        serve(Path(sys.argv[1]), sys.stdin, replies)


if __name__ == "__main__":
    main()
