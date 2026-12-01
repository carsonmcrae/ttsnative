# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Translate Chatterbox studio operations to the worker protocol.

Scope: Take measurements, voice and style builds, and audition sampling.
Does NOT belong: Selecting or starting the worker, synthesis retries, and voice storage.
"""

from __future__ import annotations

from abc import abstractmethod
from collections.abc import Sequence
from pathlib import Path
from typing import Any, override

from ltts.engines.base import Audition, Delivery, SpeakerIdentity, TakeFeatures, VoiceBuilder

SYNTH_TIMEOUT_S = 300.0
STUDIO_TIMEOUT_S = 600.0  # one measure or build call (the server batches takes to stay well inside it)
# Sampling for each delivery; "natural" is Turbo's default. A lower temperature and top-k give steadier
# prosody and longer, calmer pauses (the settings a published Turbo fine-tune scored best with).
DELIVERY: dict[Delivery, dict[str, float]] = {
    "steady": {"temperature": 0.7, "topP": 0.95, "topK": 600},
    "natural": {"temperature": 0.8, "topP": 0.95},
    "expressive": {"temperature": 0.95, "topP": 0.98},
}


class ChatterboxStudio(VoiceBuilder):
    @abstractmethod
    def _call(self, op: str, timeout_s: float, **fields: Any) -> dict[str, Any]: ...

    @override
    def measure_takes(self, paths: Sequence[Path]) -> list[TakeFeatures]:
        reply = self._call("measure", STUDIO_TIMEOUT_S, paths=[str(path) for path in paths])
        return [
            TakeFeatures(
                path=Path(take["path"]),
                speaker_emb=tuple(float(value) for value in take["speakerEmb"]),
                xvector=tuple(float(value) for value in take["xvector"]),
                pitch_spread=float(take["pitchSpread"]),
                voiced_ratio=float(take["voicedRatio"]),
            )
            for take in reply["takes"]
        ]

    @override
    def build_voice(self, prompt: Path, output: Path, identity: SpeakerIdentity | None) -> None:
        session = {"speakerEmb": list(identity.speaker_emb), "xvector": list(identity.xvector)} if identity else {}
        self._call("build", STUDIO_TIMEOUT_S, prompt=str(prompt), output=str(output), **session)

    @override
    def build_style(self, prompts: Sequence[Path], output: Path) -> float:
        reply = self._call("style", STUDIO_TIMEOUT_S, prompts=[str(path) for path in prompts], output=str(output))
        return float(reply["seconds"])

    @override
    def audition(self, request: Audition) -> list[float]:
        optional: dict[str, Any] = {"speakerEmb": list(request.target)} if request.target else {}
        if request.adapter is not None:
            optional["adapter"] = str(request.adapter)
        reply = self._call(
            "audition",
            SYNTH_TIMEOUT_S * max(len(request.texts), 1),
            conditioning=str(request.conditioning),
            texts=list(request.texts),
            outputs=[str(output) for output in request.outputs],
            seed=request.seed,
            **optional,
            **DELIVERY[request.delivery],
        )
        return [float(score) for score in reply["scores"]]
