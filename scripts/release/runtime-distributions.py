# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Compare the bundled interpreter's installed distributions to the release's frozen export.

Scope: Release candidates only. Reads metadata without importing server or inference modules.
Does NOT belong: Resolving, installing or downloading packages.
"""

from __future__ import annotations

import json
import platform
import sys
from importlib.metadata import distributions
from pathlib import Path

from packaging.requirements import Requirement
from packaging.utils import canonicalize_name
from packaging.version import Version


def expected_distributions(export: Path, release: str) -> dict[str, Version]:
    """Read exactly the package/version entries selected by this interpreter's environment markers."""
    expected = {"ltts": Version(release)}
    for line in export.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith(("#", " ")):
            continue
        requirement = Requirement(line.removesuffix("\\").strip())
        if requirement.marker is not None and not requirement.marker.evaluate():
            continue
        (specifier,) = requirement.specifier
        name = canonicalize_name(requirement.name)
        if specifier.operator != "==" or name in expected or requirement.url:
            raise ValueError(f"Expected a unique frozen version for {name}")
        expected[name] = Version(specifier.version)
    if len(expected) == 1:
        raise ValueError("The frozen release requirements export is empty")
    return expected


def inventory(export: Path, release: str) -> dict[str, object]:
    """Read only this bundled Python's site-packages and reject missing, extra or changed versions."""
    python = Path(sys.executable).parent
    actual: dict[str, Version] = {}
    for metadata in distributions(path=[str(python / "Lib" / "site-packages")]):
        name = canonicalize_name(metadata.metadata["Name"])
        if name in actual:
            raise ValueError(f"Bundled Python has more than one distribution named {name}")
        actual[name] = Version(metadata.version)
    expected = expected_distributions(export, release)
    if actual != expected:
        differences = sorted(set(actual.items()) ^ set(expected.items()))
        detail = ", ".join(f"{name}=={version}" for name, version in differences)
        raise ValueError(f"Bundled Python distributions differ from the frozen export: {detail}")
    return {"python": platform.python_version(), "distributions": {name: str(actual[name]) for name in sorted(actual)}}


if __name__ == "__main__":
    sys.stdout.write(json.dumps(inventory(Path(sys.argv[1]), sys.argv[2])) + "\n")
