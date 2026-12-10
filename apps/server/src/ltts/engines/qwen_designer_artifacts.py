# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Describe the exact optional Qwen model and Windows runtime files.

Scope: Trusted URLs, pin fingerprints, download sizes and offline Python requirements.
Does NOT belong: Network activity or selecting an inference device.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

from ltts.modelstore.store import Artifact, ArtifactFile

ASSETS = Path(__file__).with_name("voice_designer_assets")
ENGINE_ID = "qwen-designer"
PYTHON_VERSION = "3.11.18"
# Pinned Hub URLs can redirect through Hugging Face's documented AWS or GCP download CDN.
MODEL_HOSTS = frozenset(
    {
        "huggingface.co",
        "cas-bridge.xethub.hf.co",
        "cdn-lfs.huggingface.co",
        "us.aws.cdn.hf.co",
        "us.gcp.cdn.hf.co",
    }
)
WHEEL_HOSTS = frozenset({"files.pythonhosted.org", "download-r2.pytorch.org", "download.pytorch.org"})
TOKENIZER_WEIGHTS = "speech_tokenizer/model.safetensors"


@dataclass(frozen=True, slots=True)
class Requirement:
    name: str
    version: str
    file: ArtifactFile

    def line(self) -> str:
        return f"{self.name}=={self.version} --hash=sha256:{self.file.sha256}"


def _models(contents: bytes) -> dict[str, Artifact]:
    return {
        key: Artifact(
            key,
            ENGINE_ID,
            f"Qwen Voice Designer {key}",
            f"https://huggingface.co/Qwen/{repo}/tree/{revision}",
            "Apache-2.0",
            tuple(ArtifactFile(*file) for file in files),
        )
        for key, repo, revision, files in json.loads(contents)
    }


def _revision(model_pins: bytes, runtime_pins: bytes) -> str:
    return hashlib.sha256(PYTHON_VERSION.encode() + model_pins + runtime_pins).hexdigest()


_MODEL_PINS = (ASSETS / "models.json").read_bytes().replace(b"\r\n", b"\n")
_RUNTIME_PINS = (ASSETS / "windows-runtime.json").read_bytes().replace(b"\r\n", b"\n")
PACK_REVISION = _revision(_MODEL_PINS, _RUNTIME_PINS)
# Earlier installs hashed checkout bytes. Accept CRLF renderings of these exact pins.
PACK_REVISION_ALIASES = frozenset(
    _revision(models, runtime)
    for models in (_MODEL_PINS, _MODEL_PINS.replace(b"\n", b"\r\n"))
    for runtime in (_RUNTIME_PINS, _RUNTIME_PINS.replace(b"\n", b"\r\n"))
) - {PACK_REVISION}
MODELS = _models(_MODEL_PINS)
REQUIREMENTS = tuple(
    Requirement(name, version, ArtifactFile(*file)) for name, version, *file in json.loads(_RUNTIME_PINS)
)
WHEELS = Artifact(
    "windows-runtime",
    ENGINE_ID,
    "Qwen Voice Designer Python runtime",
    "https://pypi.org/project/qwen-tts/0.1.1/",
    "See the optional runtime dependency credits.",
    tuple(requirement.file for requirement in REQUIREMENTS),
)
# Wheel imports packaging while building the pinned source distributions offline.
BUILD_REQUIREMENTS = frozenset({"packaging", "setuptools", "wheel"})
# A managed Python interpreter is also fetched if this app has not already installed it.
PYTHON_DOWNLOAD_ALLOWANCE = 45_000_000
MODEL_DOWNLOAD_BYTES = MODELS["VoiceDesign"].total_bytes + sum(
    file.size for file in MODELS["Base"].files if file.name != TOKENIZER_WEIGHTS
)
DOWNLOAD_BYTES = MODEL_DOWNLOAD_BYTES + WHEELS.total_bytes + PYTHON_DOWNLOAD_ALLOWANCE
STAGING_BYTES = 20_000_000_000
