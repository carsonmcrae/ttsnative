# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Run an offline Qwen Voice Designer feasibility trial.

Scope: Generate matched previews and reuse one generated reference in a new process.
Does NOT belong: Model installation, the production voice registry, or listening scores.
"""

from __future__ import annotations

import argparse
import hashlib
import importlib.metadata
import json
import os
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

MODEL_MANIFEST = (
    Path(__file__).resolve().parents[2]
    / "apps/server/src/ltts/engines/voice_designer_assets/models.json"
)
REFERENCE_TEXT = "The train should be here by now. Wait, did you hear that bell?"
LANGUAGE = "English"


def digest(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def verify_weights(model_dir: Path, variant: str) -> str:
    manifest = json.loads(MODEL_MANIFEST.read_text(encoding="utf-8"))
    weights = {
        name: sha256
        for model, _, _, files in manifest
        if model == variant
        for name, _, _, sha256 in files
    }
    for relative in ("model.safetensors", "speech_tokenizer/model.safetensors"):
        if digest(model_dir / relative) != weights[relative]:
            raise ValueError(f"Unexpected checkpoint weights: {relative}")
    return weights["model.safetensors"]


def load_model(model_dir: Path, device: str) -> tuple[Any, Any]:
    # The process accepts local folders only. It never resolves a model name via the network.
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    if importlib.metadata.version("qwen-tts") != "0.1.1":
        raise ValueError("This trial requires the reviewed qwen-tts 0.1.1 runtime.")
    import torch
    from qwen_tts import Qwen3TTSModel

    cuda = device == "cuda"
    if cuda and not torch.cuda.is_available():
        raise ValueError(
            "This trial requires a working CUDA runtime for the requested GPU run."
        )
    if cuda:
        torch.cuda.reset_peak_memory_stats()
    model = Qwen3TTSModel.from_pretrained(
        str(model_dir),
        device_map="cuda:0" if cuda else "cpu",
        dtype=torch.bfloat16 if cuda else torch.float32,
        attn_implementation="sdpa",
        local_files_only=True,
        use_safetensors=True,
        trust_remote_code=False,
    )
    if model.device.type != device:
        raise ValueError(
            f"The model initialized on {model.device.type}, expected {device}."
        )
    return model, torch


def write_clip(path: Path, samples: Any, rate: int, seconds: float) -> dict[str, float]:
    import numpy as np
    import soundfile as sf

    samples = np.asarray(samples)
    if (
        rate <= 0
        or samples.ndim != 1
        or samples.size == 0
        or not np.isfinite(samples).all()
    ):
        raise ValueError("The model produced invalid audio.")
    duration = samples.size / rate
    if duration < 0.25 or np.max(np.abs(samples)) < 0.01:
        raise ValueError("The model produced an empty or nearly silent clip.")
    sf.write(path, samples, rate, subtype="PCM_16")
    return {
        "generatedSeconds": seconds,
        "audioSeconds": duration,
        "realTimeFactor": seconds / duration,
    }


def write_json(path: Path, data: object) -> None:
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def design(model: Any, stage: Path, description: str) -> list[dict[str, float]]:
    metrics = []
    for index in range(1, 4):
        start = time.perf_counter()
        audio, rate = model.generate_voice_design(
            text=REFERENCE_TEXT, language=LANGUAGE, instruct=description
        )
        candidate = stage / f"candidate-{index}"
        candidate.mkdir()
        reference = candidate / "reference.wav"
        metrics.append(
            write_clip(reference, audio[0], rate, time.perf_counter() - start)
        )
        write_json(
            candidate / "voice.json",
            {
                "schema": 1,
                "sha256": digest(reference),
                "text": REFERENCE_TEXT,
                "language": LANGUAGE,
            },
        )
    return metrics


def read_voice(path: Path) -> tuple[Path, str]:
    data = json.loads((path / "voice.json").read_text(encoding="utf-8"))
    reference = path / "reference.wav"
    if (
        not isinstance(data, dict)
        or data.get("schema") != 1
        or data.get("language") != LANGUAGE
        or data.get("text") != REFERENCE_TEXT
        or data.get("sha256") != digest(reference)
    ):
        raise ValueError("The saved Voice Designer trial reference failed validation.")
    return reference, data["text"]


def render(
    model: Any, stage: Path, voice: Path, passages_file: Path
) -> list[dict[str, float]]:
    import soundfile as sf
    from torch.nn.functional import cosine_similarity

    reference, text = read_voice(voice)
    audio, rate = sf.read(reference, dtype="float32")
    prompt = model.create_voice_clone_prompt(ref_audio=(audio, rate), ref_text=text)
    passages = [
        line.strip()
        for line in passages_file.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    if not passages:
        raise ValueError("Provide at least one passage on its own line.")
    metrics = []
    for index, passage in enumerate(passages, start=1):
        start = time.perf_counter()
        output, rate = model.generate_voice_clone(
            text=passage, language=LANGUAGE, voice_clone_prompt=prompt
        )
        path = stage / f"passage-{index:03}.wav"
        clip = write_clip(path, output[0], rate, time.perf_counter() - start)
        saved, saved_rate = sf.read(path, dtype="float32")
        measured = model.create_voice_clone_prompt(
            ref_audio=(saved, saved_rate), x_vector_only_mode=True
        )
        # This model's own embedding is a comparison aid for listening, not independent validation.
        clip["referenceEmbeddingCosine"] = float(
            cosine_similarity(
                prompt[0].ref_spk_embedding.float(),
                measured[0].ref_spk_embedding.float(),
                dim=-1,
            ).item()
        )
        metrics.append(clip)
    return metrics


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="operation", required=True)
    design_args = commands.add_parser(
        "design", help="Generate three comparable preview voices."
    )
    design_args.add_argument("--description", required=True)
    render_args = commands.add_parser(
        "render", help="Reuse a saved preview as a voice identity."
    )
    render_args.add_argument("--voice", type=Path, required=True)
    render_args.add_argument("--passages", type=Path, required=True)
    for command in (design_args, render_args):
        command.add_argument("--model", type=Path, required=True)
        command.add_argument("--output", type=Path, required=True)
        command.add_argument("--device", choices=("cpu", "cuda"), required=True)
    args = parser.parse_args()

    try:
        if args.output.exists():
            raise ValueError("Choose a new output folder for each trial.")
        model_dir = args.model.resolve(strict=True)
        creating = args.operation == "design"
        weights_sha256 = verify_weights(
            model_dir, "VoiceDesign" if creating else "Base"
        )
        start = time.perf_counter()
        model, torch = load_model(model_dir, args.device)
        load_seconds = time.perf_counter() - start
        with TemporaryDirectory(
            prefix="voice-design-", dir=args.output.parent
        ) as temporary:
            stage = Path(temporary) / "results"
            stage.mkdir()
            with torch.inference_mode():
                clips = (
                    design(model, stage, args.description)
                    if creating
                    else render(model, stage, args.voice, args.passages)
                )
            report = {
                "device": args.device,
                "weightsSha256": weights_sha256,
                "modelLoadSeconds": load_seconds,
                "clips": clips,
            }
            if args.device == "cuda":
                report["peakCudaAllocatedBytes"] = torch.cuda.max_memory_allocated()
                report["peakCudaReservedBytes"] = torch.cuda.max_memory_reserved()
            write_json(stage / "metrics.json", report)
            stage.rename(args.output)
    except (OSError, ValueError, importlib.metadata.PackageNotFoundError) as exc:
        parser.exit(1, f"Voice Designer trial: {exc}\n")


if __name__ == "__main__":
    main()
