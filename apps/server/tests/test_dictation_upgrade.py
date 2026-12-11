# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify when an existing model can be reused for a dictation upgrade.

Scope: Checksums, input size, and refusal to reuse files reached through links.
Does NOT belong: Runtime provisioning or installed transcription acceptance.
"""

from __future__ import annotations

import hashlib
from pathlib import Path

import pytest

from ltts import dictation


@pytest.mark.parametrize(
    "condition", ["verified", "corrupt", "oversized", "junction", "linked runtime", "linked model"]
)
def test_reuse_verifies_the_old_model(condition: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    previous = tmp_path / "previous"
    previous.mkdir()
    model = previous / dictation._MODEL_NAME
    destination = tmp_path / "new-model.bin"
    expected = b"model"
    size = len(expected) if condition == "oversized" else 100
    model.write_bytes(b"corrupt" if condition in {"corrupt", "oversized"} else expected)
    monkeypatch.setattr(dictation, "_MODEL", (dictation._MODEL[0], hashlib.sha256(expected).hexdigest(), size))
    if condition == "junction":
        monkeypatch.setattr(Path, "is_junction", lambda path: path == previous)
    if condition.startswith("linked"):
        linked = previous if condition == "linked runtime" else model
        symlink = Path.is_symlink
        monkeypatch.setattr(Path, "is_symlink", lambda path: path == linked or symlink(path))
    assert dictation._reuse_model(previous, destination) is (condition == "verified")
    if condition == "verified":
        assert destination.read_bytes() == expected
        assert model.read_bytes() == expected
