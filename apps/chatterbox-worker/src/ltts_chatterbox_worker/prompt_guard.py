# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Separate cloned speaker identity from Chatterbox Turbo's speech continuation prompt.

Scope: Check the T3 output before waveform generation. Never log or persist prompt tokens.
Does NOT belong: Transcript comparison or choosing a new sampling seed.
"""

from __future__ import annotations

from collections.abc import Iterator
from copy import copy
from typing import Any

_WINDOW = 12
_DIVERSITY = 8
# chatterbox-tts 0.1.7 models/s3tokenizer/s3tokenizer.py and models/s3gen/const.py
_TOKENS_PER_SECOND = 25
_SILENCE = 4299


class CopiedSpeechError(Exception):
    """The decoder copied a distinctive run of the reference recording."""


def _phrases(tokens: list[int]) -> Iterator[tuple[int, ...]]:
    """Match distinctive 12-token windows exactly or with one changed or shifted token.

    Omitting each position in turn preserves all previous exact matches and also
    catches a decoder that diverges briefly during an otherwise copied phrase.
    Low-diversity runs such as silence still do not count as evidence.
    """
    for start in range(len(tokens) - _WINDOW + 1):
        window = tokens[start : start + _WINDOW]
        if len(set(window)) >= _DIVERSITY:
            for cut in range(_WINDOW):
                yield tuple(window[:cut] + window[cut + 1 :])


def _prompt_start(tokens: list[int]) -> int:
    """Leave the opening out of a sufficiently long prompt, keeping a continuous later passage.

    Turbo needs speech context even with both speaker embeddings. Prefer the end
    of an internal pause, never splice unrelated frames or replace the speaker.
    """
    first = next((i for i, token in enumerate(tokens) if token != _SILENCE), len(tokens))
    start = first + _TOKENS_PER_SECOND
    limit = min(2 * _TOKENS_PER_SECOND, len(tokens) // 4, len(tokens) - 4 * _TOKENS_PER_SECOND)
    if start > limit:
        return 0
    for cursor in range(start, limit + 1):
        if tokens[cursor] != _SILENCE and tokens[cursor - 3 : cursor] == [_SILENCE] * 3:
            start = cursor
            break
    speech = [token for token in tokens[start:] if token != _SILENCE]
    if len(speech) < 2 * _TOKENS_PER_SECOND or len(set(speech)) < _DIVERSITY:
        return 0
    return start


class _CheckedDecoder:
    def __init__(self, decoder: Any) -> None:
        self._decoder = decoder

    def __getattr__(self, name: str) -> Any:
        return getattr(self._decoder, name)

    def inference_turbo(self, **kwargs: Any) -> Any:
        local = copy(kwargs["t3_cond"])
        prompt = local.cond_prompt_speech_tokens
        # Turbo passes raw reference speech directly into GPT-2. Do not remove
        # all its context: the model can run on without following the text.
        # Never reuse a stale speech embedding after changing its token sequence.
        source = [] if prompt is None else prompt.flatten().tolist()
        local.cond_prompt_speech_emb = None
        if start := _prompt_start(source):
            local.cond_prompt_speech_tokens = prompt[..., start:]
        kwargs["t3_cond"] = local
        result = self._decoder.inference_turbo(**kwargs)
        if source:
            # Compare against the entire original, including the omitted opening.
            phrases = set(_phrases(source))
            if phrases and not phrases.isdisjoint(_phrases(result.flatten().tolist())):
                raise CopiedSpeechError
        return result


def checked_model(model: Any) -> Any:
    """Share loaded weights, keeping the guard local to this render and off the training model."""
    checked = copy(model)
    checked.t3 = _CheckedDecoder(model.t3)
    return checked
