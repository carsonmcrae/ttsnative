# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Prepare the verified upstream ImageMath backport and record wheel provenance.

Scope: Pillow 13.0.0 sources, one reviewed source patch, and CPython 3.11 wheel receipts.
Does NOT belong: Uploading or publishing artifacts, or selecting application dependencies.
"""

import argparse
import difflib
import hashlib
import json
import os
import subprocess
from pathlib import Path
from urllib.request import urlopen

BASE = "293218ad059d994baf1777d882911bed6a49704a"
PARENT = "fe7bdd483f5d229003a9d98b32e9ce96a99f16fa"
FIX = "f1d7ae17507a9131ee5f7599dd045a6ef4d40e08"
SOURCE = "src/_imagingmath.c"
VERSION = "13.0.0+ttsnative.1"
PATCH_SHA256 = "d0b302e442757867a2ddb4ce942f34c9e2017e21a43e782435e19f08ea2f991a"
PATCHED_SOURCE_SHA256 = "d697d3af7939a965bd9d1d8778b4e5a65d9393cbaa9b74f8146e1f6a3de7d1dc"
SOURCE_DIGESTS = {
    BASE: "ec159e5f604c49120db05879aecb50bf18e69a9ec71e1d765fb2315cfe5712a9",
    PARENT: "6dcdc24a1f62a49b4002a09c25cfb50e4f04355a21f61c71439e8e274d2ee885",
    FIX: "f0a2b2b6be3127f25d3e03abcbfc6d0fe91832d81a6ca02a19d71e7c19e00d2a",
}


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def source_at(commit: str) -> bytes:
    url = f"https://raw.githubusercontent.com/python-pillow/Pillow/{commit}/{SOURCE}"
    with urlopen(url, timeout=30) as response:
        source = response.read(128 * 1024)
    if digest(source) != SOURCE_DIGESTS[commit]:
        raise ValueError(f"Upstream Pillow source did not match the pinned digest for {commit}")
    return source


def apply(source_dir: Path, smoke: Path) -> None:
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=source_dir, text=True).strip()
    if commit != BASE:
        raise ValueError(f"The Pillow checkout must be at {BASE}")
    native = source_dir / SOURCE
    source = native.read_bytes().replace(b"\r\n", b"\n")
    if digest(source) != SOURCE_DIGESTS[BASE]:
        raise ValueError("The checked-out Pillow 13.0.0 source did not match the pinned digest")
    change = "".join(
        difflib.unified_diff(
            source_at(PARENT).decode().splitlines(keepends=True),
            source_at(FIX).decode().splitlines(keepends=True),
            fromfile=f"a/{SOURCE}",
            tofile=f"b/{SOURCE}",
        )
    ).encode()
    if digest(change) != PATCH_SHA256:
        raise ValueError("The computed upstream Pillow patch did not match the pinned digest")
    native.write_bytes(source)
    git_apply = ["git", "-c", "core.autocrlf=false", "apply"]
    subprocess.run([*git_apply, "--check", "-"], cwd=source_dir, input=change, check=True)
    subprocess.run([*git_apply, "-"], cwd=source_dir, input=change, check=True)
    if digest(native.read_bytes()) != PATCHED_SOURCE_SHA256:
        raise ValueError("The patched Pillow source did not match the pinned digest")
    version_file = source_dir / "src/PIL/_version.py"
    version_text = version_file.read_text(encoding="utf-8")
    old_line = '__version__ = "13.0.0"'
    if version_text.count(old_line) != 1:
        raise ValueError("Unexpected Pillow version declaration")
    version_file.write_text(version_text.replace(old_line, f'__version__ = "{VERSION}"'), encoding="utf-8")
    (source_dir / "ttsnative-backport-smoke.py").write_bytes(smoke.read_bytes())
    (source_dir / "ttsnative-backport-provenance.json").write_text(
        json.dumps(
            {
                "package": "pillow",
                "version": VERSION,
                "advisory": "GHSA-rr9w-vmjp-9cg9",
                "upstreamBase": BASE,
                "upstreamFix": FIX,
                "upstreamSource": SOURCE,
                "upstreamSourceSha256": SOURCE_DIGESTS,
                "patchSha256": PATCH_SHA256,
                "patchedSourceSha256": PATCHED_SOURCE_SHA256,
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )


def record(provenance: Path, wheelhouse: Path) -> None:
    wheels = list(wheelhouse.glob("*.whl"))
    if len(wheels) != 1 or not wheels[0].name.startswith(f"pillow-{VERSION}-cp311-cp311-"):
        raise ValueError("Expected exactly one patched Pillow CPython 3.11 wheel")
    wheel = wheels[0]
    wheel_sha = digest(wheel.read_bytes())
    receipt = json.loads(provenance.read_text(encoding="utf-8"))
    receipt["wheel"] = {"name": wheel.name, "size": wheel.stat().st_size, "sha256": wheel_sha}
    receipt["build"] = {
        "repository": os.environ["GITHUB_REPOSITORY"],
        "commit": os.environ["GITHUB_SHA"],
        "runId": os.environ["GITHUB_RUN_ID"],
        "attempt": os.environ["GITHUB_RUN_ATTEMPT"],
        "runnerOs": os.environ["RUNNER_OS"],
        "runnerArch": os.environ["RUNNER_ARCH"],
    }
    (wheelhouse / "provenance.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    (wheelhouse / "SHA256SUMS.txt").write_text(f"{wheel_sha}  {wheel.name}\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest="mode", required=True)
    patch = modes.add_parser("apply")
    patch.add_argument("source", type=Path)
    patch.add_argument("smoke", type=Path)
    evidence = modes.add_parser("record")
    evidence.add_argument("provenance", type=Path)
    evidence.add_argument("wheelhouse", type=Path)
    args = parser.parse_args()
    if args.mode == "apply":
        apply(args.source, args.smoke)
    else:
        record(args.provenance, args.wheelhouse)


if __name__ == "__main__":
    main()
