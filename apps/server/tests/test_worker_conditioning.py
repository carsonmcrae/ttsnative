# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Check Chatterbox voice selection after an interrupted preview.

Scope: The worker's narration and audition handlers using synthetic conditioning and a failing renderer.
Does NOT belong: Real model inference or listening evaluation.
"""

from __future__ import annotations

import importlib
import os
import runpy
import sys
from types import SimpleNamespace

import numpy as np
import pytest

from ltts.config import REPO_ROOT


def test_interrupted_audition_does_not_change_the_resumed_narration_voice(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.syspath_prepend(str(REPO_ROOT / "apps" / "chatterbox-worker" / "src"))
    compat = importlib.import_module("ltts_chatterbox_worker.compat")
    studio = importlib.import_module("ltts_chatterbox_worker.studio")
    with monkeypatch.context() as startup:
        startup.setattr(os, "environ", os.environ.copy())
        startup.setattr(compat, "install_pkg_resources_shim", lambda: False)
        startup.setattr(compat, "preload_vc_runtime", lambda _path: [])
        worker = runpy.run_module("ltts_chatterbox_worker.__main__")["Worker"]()

    worker.model = SimpleNamespace(conds="default voice", sr=24_000, device="cpu")
    worker.default_conds = worker.model.conds
    monkeypatch.setitem(sys.modules, "librosa", SimpleNamespace())
    monkeypatch.setitem(sys.modules, "soundfile", SimpleNamespace(write=lambda *_args, **_kwargs: None))
    monkeypatch.setitem(sys.modules, "chatterbox.models.s3tokenizer", SimpleNamespace(S3_SR=16_000))
    monkeypatch.setattr(studio, "load_conditioning", lambda path, *_args: path)
    voices: list[str] = []

    def generate(model: SimpleNamespace, text: str, *_args: object) -> np.ndarray:
        voices.append(model.conds)
        if text == "Preview.":
            raise RuntimeError("interrupted preview")
        return np.zeros(2, dtype=np.float32)

    monkeypatch.setattr(studio, "generate", generate)
    narration = {"conditioning": "narrator", "text": "Narration.", "output": "narration.wav"}
    worker.synthesize(narration)
    with pytest.raises(RuntimeError, match="interrupted preview"):
        worker.audition(
            {"conditioning": "preview", "texts": ["Preview."], "outputs": ["preview.wav"], "speakerEmb": [1]}
        )
    worker.synthesize(narration)

    assert voices == ["narrator", "preview", "narrator"]
