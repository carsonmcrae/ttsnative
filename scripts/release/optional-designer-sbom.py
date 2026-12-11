# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Export the on-demand Windows x64 Voice Designer pins as CycloneDX.

Scope: The exact artifact URLs, SHA-256 digests, Python distributions and model revisions the installer uses.
Does NOT belong: Downloading or installing the optional assets.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from urllib.parse import quote, urlsplit

from ltts.engines.qwen_designer_artifacts import (
    MODEL_HOSTS,
    MODELS,
    PACK_REVISION,
    PYTHON_VERSION,
    REQUIREMENTS,
    WHEEL_HOSTS,
)
from ltts.modelstore.store import ArtifactFile


def _source(file: ArtifactFile, hosts: frozenset[str]) -> dict[str, object]:
    url = urlsplit(file.url)
    if (
        url.scheme != "https"
        or url.netloc not in hosts
        or file.size <= 0
        or re.fullmatch(r"[a-f0-9]{64}", file.sha256) is None
    ):
        raise ValueError(f"Invalid source pin for {file.name}")
    return {
        "externalReferences": [{"type": "distribution", "url": file.url}],
        "hashes": [{"alg": "SHA-256", "content": file.sha256}],
        "properties": [{"name": "ttsnative:download:size", "value": str(file.size)}],
    }


def _bom() -> dict[str, object]:
    components: list[dict[str, object]] = []
    for requirement in REQUIREMENTS:
        components.append(
            {
                "type": "library",
                "name": requirement.name,
                "version": requirement.version,
                "purl": f"pkg:pypi/{requirement.name}@{quote(requirement.version, safe='')}",
                **_source(requirement.file, WHEEL_HOSTS),
            }
        )
    for model in MODELS.values():
        prefix = model.source.replace("/tree/", "/resolve/", 1) + "/"
        for file in model.files:
            if file.url != prefix + file.name:
                raise ValueError(f"Invalid pinned model source for {file.name}")
            components.append({"type": "file", "name": f"{model.id}/{file.name}", **_source(file, MODEL_HOSTS)})
    return {
        "bomFormat": "CycloneDX",
        "specVersion": "1.5",
        "version": 1,
        "metadata": {
            "component": {"type": "application", "name": "TTSNative Voice Designer", "version": PACK_REVISION},
            "properties": [
                {"name": "ttsnative:platform", "value": "windows-x64"},
                {"name": "ttsnative:delivery", "value": "on-demand"},
                {"name": "ttsnative:python", "value": PYTHON_VERSION},
            ],
        },
        "components": components,
    }


if __name__ == "__main__":
    Path(sys.argv[1]).write_text(json.dumps(_bom(), indent=2) + "\n", encoding="utf-8")
