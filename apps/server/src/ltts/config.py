# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Centralised, validated runtime configuration for the server.

Scope: Every tunable limit, path and network setting, read from ``LTTS_*`` environment variables
(or a repository ``.env`` file) with conservative defaults. Derived paths are created on demand.
Does NOT belong: Per-user preferences (stored in the database) or model artifact pins
(``modelstore/manifest.json``).
"""

from __future__ import annotations

import json
import os
import re
from functools import cached_property
from pathlib import Path
from typing import Any, Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

MB = 1024 * 1024
REPO_ROOT = Path(__file__).resolve().parents[4]
ENV_FILE = REPO_ROOT / ".env"
ENV_PREFIX = "ltts_"
LOOPBACK_HOSTS = ("127.0.0.1", "::1", "localhost")
# NAME=value, with an optional "export", quotes, and a comment after a space.
_ENV_LINE = re.compile(
    r"""\s*(?:export\s+)?(?P<name>[^\s=#'"]+)\s*=\s*"""
    r"""(?:(?P<quote>['"])(?P<quoted>(?:\\.|(?!(?P=quote))[^\\])*)(?P=quote)"""
    r"""|(?P<plain>(?!['"])(?:[^\s#]|\s+[^\s#]|(?<=\S)\#)*))\s*(?:\#.*)?"""
)
_ENV_REFERENCE = re.compile(r"\$\{([^}:]*)(?::-([^}]*))?\}")


def read_env_file(path: Path) -> dict[str, str]:
    """The variables in a ``.env`` file, or none without one. ``${NAME}`` stands for an earlier or real variable."""
    values: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8-sig").splitlines() if path.is_file() else ():
        if found := _ENV_LINE.fullmatch(line):
            # Only quotes and backslashes can be escaped, so a quoted Windows path keeps its backslashes.
            value = found["plain"] or re.sub(r"""\\(["'\\])""", r"\1", found["quoted"] or "")
            values[found["name"]] = _ENV_REFERENCE.sub(
                lambda name: values.get(name[1]) or os.environ.get(name[1]) or name[2] or "", value
            )
    return values


def loopback_origin(host: str, port: int) -> str:
    """Origin for the private native-agent listener and its local UI."""
    if host not in LOOPBACK_HOSTS:
        raise ValueError("A loopback host is required.")
    hostname = f"[{host}]" if ":" in host else host
    suffix = f":{port}" if port != 80 else ""
    return f"http://{hostname}{suffix}"


class Settings(BaseModel):
    """Server settings. Field names map to ``LTTS_<NAME>`` environment variables."""

    model_config = ConfigDict(extra="ignore", validate_default=True)

    env: Literal["development", "production", "test"] = "production"
    data_dir: Path = REPO_ROOT / "data"
    manuscript_backup_dir: Path | None = Field(default=None, description="Overrides the host Documents default")
    error_log_dir: Path | None = Field(default=None, description="Defaults to <data_dir>/logs")
    models_dir: Path | None = Field(default=None, description="Defaults to <data_dir>/models")
    engines_dir: Path | None = Field(default=None, description="Defaults to <data_dir>/engines")
    # Read-only models shipped with the desktop app, used until the user's own copy exists.
    bundled_models_dir: Path | None = None
    bundled_books: bool = True
    # The desktop app's version (a release number or a development identifier), so every version the
    # app shows is the same; the package version otherwise.
    build_version: str | None = Field(default=None, max_length=120)

    # Network exposure. Loopback only unless the user explicitly opts in (see docs/guides/lan-access.md).
    host: str = "127.0.0.1"
    allow_network: bool = False
    access_token: str | None = Field(default=None, min_length=24)
    extra_allowed_hosts: list[str] = Field(default_factory=list)
    lan_certfile: Path | None = None
    lan_keyfile: Path | None = None

    # Private native-agent discovery. A zero port leaves the bridge unpublished and disabled.
    agent_port: int = Field(default=0, ge=0, le=65535)
    agent_ui_url: str | None = None
    agent_kind: Literal["source", "desktop"] = "source"
    agent_launcher: str | None = None
    agent_source_root: Path | None = None
    agent_discovery_dir: Path | None = None

    # CLI/MCP upload warning threshold and non-file request / remote page budget.
    max_upload_mb: int = Field(default=25, ge=1, le=500)
    # Independent extraction limits enforced after a file is accepted.
    max_text_chars: int = Field(default=2_000_000, ge=1_000)
    max_pdf_pages: int = Field(default=2_000, ge=1)
    max_archive_entries: int = Field(default=5_000, ge=10)
    max_archive_uncompressed_mb: int = Field(default=300, ge=1)
    max_compression_ratio: int = Field(default=200, ge=10)
    extraction_timeout_s: float = Field(default=90.0, gt=0)
    extraction_memory_mb: int = Field(default=1_536, ge=128)
    max_concurrent_extractions: int = Field(default=2, ge=1, le=8)
    max_documents: int = Field(default=500, ge=1)

    # Audio and storage.
    audio_cache_max_mb: int = Field(default=2_048, ge=64)
    min_free_disk_mb: int = Field(default=500, ge=0)
    max_voice_reference_s: float = Field(default=60.0, gt=5)
    max_voice_profiles: int = Field(default=50, ge=1)
    # Studio voices: usable speech needed before a build, per-session limits, and one imported file's length.
    min_studio_speech_s: float = Field(default=300.0, ge=10)
    max_session_takes: int = Field(default=200, ge=1)
    max_voice_import_s: float = Field(default=1_800.0, gt=10)

    # Synthesis.
    warm_up_engines: bool = True
    clone_worker_idle_unload_s: float = Field(default=600.0, ge=30)

    # The optional local speech API (off until it is switched on in Settings; see docs/guides/local-speech-api.md).
    speech_api_max_chars: int = Field(default=4_000, ge=100, le=20_000)
    speech_api_requests_per_minute: int = Field(default=60, ge=1, le=600)
    speech_api_timeout_s: float = Field(default=120.0, ge=5, le=900)

    @model_validator(mode="before")
    @classmethod
    def _from_environment(cls, given: dict[str, Any]) -> dict[str, Any]:
        """Explicit values win over the environment, which wins over the ``.env`` file."""
        found = {
            name.lower(): value for source in (read_env_file(ENV_FILE), os.environ) for name, value in source.items()
        }
        named = {name.removeprefix(ENV_PREFIX): value for name, value in found.items() if name.startswith(ENV_PREFIX)}
        return {**named, **given}

    @field_validator("extra_allowed_hosts", mode="before")
    @classmethod
    def _hosts_from_json(cls, value: Any) -> Any:
        return json.loads(value) if isinstance(value, str) else value

    @field_validator("host")
    @classmethod
    def _strip_host(cls, value: str) -> str:
        return value.strip()

    @field_validator("agent_ui_url")
    @classmethod
    def _agent_origin(cls, value: str | None) -> str | None:
        if value is None:
            return None
        parsed = urlsplit(value)
        hostname = parsed.hostname or ""
        port = parsed.port if parsed.port is not None else 80
        if (
            parsed.scheme != "http"
            or hostname not in LOOPBACK_HOSTS
            or parsed.username is not None
            or parsed.password is not None
            or parsed.path
            or parsed.query
            or parsed.fragment
            or not 1 <= port <= 65535
        ):
            raise ValueError("The agent UI URL must be an HTTP loopback origin.")
        return loopback_origin(hostname, port)

    @cached_property
    def resolved_models_dir(self) -> Path:
        return (self.models_dir or self.data_dir / "models").resolve()

    @cached_property
    def resolved_engines_dir(self) -> Path:
        return (self.engines_dir or self.data_dir / "engines").resolve()

    @cached_property
    def resolved_data_dir(self) -> Path:
        return self.data_dir.resolve()

    def path(self, *parts: str) -> Path:
        """Return a directory inside the data dir, creating it if needed."""
        target = self.resolved_data_dir.joinpath(*parts)
        target.mkdir(parents=True, exist_ok=True)
        return target

    @property
    def database_path(self) -> Path:
        return self.path() / "ltts.sqlite3"

    @property
    def is_loopback_only(self) -> bool:
        return self.host in LOOPBACK_HOSTS and not self.allow_network

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * MB
