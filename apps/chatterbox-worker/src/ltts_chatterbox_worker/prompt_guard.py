# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Reject direct speech-token copies from Chatterbox Turbo's conditioning clip.

Scope: Check the T3 output before waveform generation. Never log or persist prompt tokens.
Does NOT belong: Transcript comparison or choosing a new sampling seed.
"""

from __future__ import annotations

from copy import copy
from typing import Any

_WINDOW = 12
_DIVERSITY = 8


class CopiedSpeechError(Exception):
    """The decoder copied a distinctive run of the reference recording."""


def _phrases(tokens: list[int]) -> set[tuple[int, ...]]:
    return {
        tuple(tokens[i : i + _WINDOW])
        for i in range(len(tokens) - _WINDOW + 1)
        if len(set(tokens[i : i + _WINDOW])) >= _DIVERSITY
    }


class _CheckedDecoder:
    def __init__(self, decoder: Any) -> None:
        self._decoder = decoder

    def __getattr__(self, name: str) -> Any:
        return getattr(self._decoder, name)

    def inference_turbo(self, **kwargs: Any) -> Any:
        prompt = kwargs["t3_cond"].cond_prompt_speech_tokens
        result = self._decoder.inference_turbo(**kwargs)
        if prompt is not None:
            generated = _phrases(result.flatten().tolist())
            if generated and not generated.isdisjoint(_phrases(prompt.flatten().tolist())):
                raise CopiedSpeechError
        return result


def checked_model(model: Any) -> Any:
    """Share loaded weights, keeping the guard local to this render and off the training model."""
    checked = copy(model)
    checked.t3 = _CheckedDecoder(model.t3)
    return checked
