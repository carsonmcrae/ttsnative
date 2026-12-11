# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Guide users through optional and explicitly authorized local assistant setup.

Scope: Hardware-based estimates, approved Ollama model downloads, and the local-only preference.
Does NOT belong: Installing the vendor runtime, conversation history, or tools that access manuscripts.
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import tempfile
from pathlib import Path
from typing import Any, Literal

import httpx
import psutil
from pydantic import ConfigDict, Field

from ltts.common import ApiModel
from ltts.container import Services
from ltts.errors import AppError, EngineUnavailableError, ForbiddenError, InsufficientStorageError
from ltts.hardware import detect_gpus
from ltts.jobs import JobContext, JobOut
from ltts.local_model import LocalModel, LocalProviderName, LocalRuntime, ModelProviderCatalog
from ltts.ollama_provider import OllamaProvider
from ltts.preferences import AssistantVerification

DOWNLOAD_KIND = "assistant-model-download"
OLLAMA_INSTALLER = "https://ollama.com/download/OllamaSetup.exe"
LLAMA_CPP_GUIDE = "https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md"
_OFFICIAL_MANIFEST = "https://registry.ollama.ai/v2/library/qwen3/manifests/"
_GB = 1_000_000_000
_MAX_SETTINGS_BYTES = 65_536


class AssistantModelOffer(ApiModel):
    name: str
    label: str
    download_bytes: int
    disk_bytes: int
    ram_bytes: int
    vram_bytes: int
    use: str
    speed: str
    recommended: bool = False


class AssistantSetupStatus(ApiModel):
    runtime: LocalRuntime
    installer_url: str
    recommendations: list[AssistantModelOffer]
    verified: list[AssistantVerification]
    active_download: JobOut | None = None


class ConfirmAssistantSetup(ApiModel):
    model_config = ConfigDict(extra="forbid")
    confirm: Literal[True]


class ChangeAssistantModel(ConfirmAssistantSetup):
    model: str = Field(min_length=1, max_length=160)


class VerifyAssistantModel(ChangeAssistantModel):
    provider: LocalProviderName = "ollama"
    custom_revision: str | None = Field(default=None, pattern=r"^[0-9a-f]{32}$")


def require_verified_model(
    services: Services, provider: ModelProviderCatalog, info: LocalModel
) -> AssistantVerification:
    for entry in services.preferences.assistant_verifications().entries:
        if (entry.provider, entry.model, entry.digest) == (provider.id, info.name, info.digest):
            return entry
    raise ForbiddenError("Verify this model in assistant setup before using it.", code="assistant_verify_model")


# Digests are the SHA-256 of the exact official registry manifests. Ollama validates the layers.
_OFFERS = (
    AssistantModelOffer(
        name="qwen3:1.7b",
        label="Qwen3 1.7B",
        download_bytes=1_359_292_957,
        disk_bytes=2 * _GB,
        ram_bytes=4 * _GB,
        vram_bytes=3 * _GB,
        use="Short drafts and everyday questions. The app checks tool calling on your computer.",
        speed="Lower memory use. Suitable for CPU testing.",
    ),
    AssistantModelOffer(
        name="qwen3:4b",
        label="Qwen3 4B",
        download_bytes=2_497_293_444,
        disk_bytes=4 * _GB,
        ram_bytes=7 * _GB,
        vram_bytes=5 * _GB,
        use="Longer revisions and more complex instructions. The app checks tool calling on your computer.",
        speed="Uses more memory and runs best with compatible GPU acceleration.",
    ),
)
_DIGESTS = {
    "qwen3:1.7b": "8f68893c685c3ddff2aa3fffce2aa60a30bb2da65ca488b61fff134a4d1730e7",
    "qwen3:4b": "359d7dd4bcdab3d86b87d73ac27966f4dbb9f5efdfcc75d34a8764a09474fae7",
}


def recommendations() -> list[AssistantModelOffer]:
    available = psutil.virtual_memory().available
    vram = max(((gpu.available_memory_mb or 0) * 1_048_576 for gpu in detect_gpus()), default=0)
    cores = psutil.cpu_count(logical=True) or 1
    larger = _OFFERS[1]
    recommended = larger if available >= larger.ram_bytes and (vram >= larger.vram_bytes or cores >= 12) else _OFFERS[0]
    return [item.model_copy(update={"recommended": item.name == recommended.name}) for item in _OFFERS]


def setup_status(services: Services, provider: ModelProviderCatalog) -> AssistantSetupStatus:
    runtime = provider.status()
    pairs = {(model.name, model.digest) for model in runtime.models}
    managed = provider.id == "ollama"
    installer_url = {"ollama": OLLAMA_INSTALLER, "llama-cpp": LLAMA_CPP_GUIDE}.get(provider.id, "")
    return AssistantSetupStatus(
        runtime=runtime,
        installer_url=installer_url,
        recommendations=recommendations() if managed else [],
        verified=[
            entry
            for entry in services.preferences.assistant_verifications().entries
            if entry.provider == provider.id and (entry.model, entry.digest) in pairs
        ],
        active_download=services.jobs.find_active(DOWNLOAD_KIND, provider.id) if managed else None,
    )


def _manifest_matches(model: str) -> None:
    # This vendor request happens only after the user approves this exact model download.
    try:
        with (
            httpx.Client(trust_env=False, follow_redirects=False, timeout=12.0) as client,
            client.stream(
                "GET",
                _OFFICIAL_MANIFEST + model.split(":", 1)[1],
                headers={"Accept": "application/vnd.docker.distribution.manifest.v2+json"},
            ) as response,
        ):
            response.raise_for_status()
            raw = b""
            for chunk in response.iter_bytes(chunk_size=4_096):
                raw += chunk
                if len(raw) > 16_384:
                    break
    except httpx.HTTPError:
        raise EngineUnavailableError("Could not verify this model with the official Ollama registry.") from None
    if hashlib.sha256(raw).hexdigest() != _DIGESTS[model]:
        raise AppError(
            "The official model has changed. An updated TTSNative catalog is required.", code="model_changed"
        )


def _download(ctx: JobContext, provider: OllamaProvider, offer: AssistantModelOffer) -> dict[str, Any]:
    ctx.check()
    _manifest_matches(offer.name)
    ctx.check()
    layers: dict[str, int] = {}

    def update(event: dict[str, Any]) -> None:
        ctx.check()
        digest, completed, total = event.get("digest"), event.get("completed"), event.get("total")
        if isinstance(digest, str) and type(completed) is int and type(total) is int:
            layers[digest] = max(0, min(total, completed))
        progress = min(sum(layers.values()) / offer.download_bytes, 0.98)
        ctx.update(progress, "Downloading model…" if progress < 0.98 else "Verifying model…")

    provider.pull(offer.name, update)
    ctx.check()
    model = provider.inspect(offer.name)
    if model.digest != _DIGESTS[offer.name]:
        raise AppError(
            "The downloaded model did not match the approved manifest. Remove it from Ollama before retrying.",
            code="model_changed",
        )
    return {"model": offer.name, "sizeBytes": model.size_bytes}


def start_download(services: Services, provider: OllamaProvider, model: str) -> JobOut:
    offer = next((item for item in _OFFERS if item.name == model), None)
    if offer is None:
        raise AppError("Choose a model from the suggested downloads.", code="model_not_approved")
    runtime = provider.status()
    if runtime.state != "ready":
        raise EngineUnavailableError("Connect a local-only Ollama installation before downloading a model.")
    if any(item.name == model for item in runtime.models):
        raise AppError("This model is already installed. Select it to verify it.", code="model_already_installed")
    folder = Path(os.environ.get("OLLAMA_MODELS") or (Path.home() / ".ollama" / "models"))
    if folder.is_dir() and shutil.disk_usage(folder).free < offer.disk_bytes:
        raise InsufficientStorageError("Free some space on the Ollama model drive and try again.")
    return services.jobs.submit(
        DOWNLOAD_KIND,
        {"model": model},
        lambda ctx: _download(ctx, provider, offer),
        key=provider.id,
    )


def _settings_bytes(path: Path) -> bytes | None:
    if path.is_symlink() or (path.exists() and not path.is_file()):
        raise ValueError("Expected an ordinary settings file.")
    try:
        with path.open("rb") as source:
            data = source.read(_MAX_SETTINGS_BYTES + 1)
    except FileNotFoundError:
        return None
    if len(data) > _MAX_SETTINGS_BYTES:
        raise ValueError("Oversized settings.")
    return data


def configure_local_only(provider: OllamaProvider, folder: Path | None = None) -> None:
    """Set the documented key in the user's config, retaining all other settings."""
    if provider.status().state != "cloud_enabled":
        raise AppError("Start Ollama before configuring its local-only mode.", code="assistant_configuration")
    root = folder if folder is not None else Path.home() / ".ollama"
    path = root / "server.json"
    if root.is_symlink() or root.is_junction() or path.is_symlink():
        raise AppError("Ollama settings are redirected. Review them in Ollama before continuing.")
    try:
        root.mkdir(exist_ok=True)
        original = _settings_bytes(path)
        settings = json.loads(original) if original is not None else {}
        if not isinstance(settings, dict):
            raise ValueError("Expected a settings object.")
        settings["disable_ollama_cloud"] = True
        serialized = json.dumps(settings, ensure_ascii=False, indent=2) + "\n"
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=root, delete=False) as output:
            temp = Path(output.name)
        try:
            temp.write_text(serialized, encoding="utf-8")
            if _settings_bytes(path) != original:
                raise ValueError("Settings changed.")
            temp.replace(path)
        finally:
            temp.unlink(missing_ok=True)
    except (OSError, ValueError, RecursionError):
        raise AppError("Could not update the Ollama settings safely. Check them in Ollama and try again.") from None
