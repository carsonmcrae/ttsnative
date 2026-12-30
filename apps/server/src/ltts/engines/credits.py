# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: What every voice says about where it comes from: a one-line credit for its card and the full wording.

Scope: One short credit and one full attribution per source of voices: Kokoro's built-in voices, Chatterbox
Turbo's built-in voice, voices cloned from a consented recording, and blends of Kokoro voices. Each says the
voice is synthetic speech and names the model and its licence; the full Kokoro wording names everything the
model's licence notice in the Windows installer credits (``apps/desktop/licenses/kokoro/README.txt``).
Does NOT belong: The licence files themselves (``apps/desktop/licenses``), engines, or how the web app shows these.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class Credit:
    short: str  # one line on a voice card
    full: str  # shown once per source, in the voice library's credits


KOKORO = Credit(
    short="Synthetic voice · Kokoro-82M, Apache-2.0",
    full=(
        "Synthetic voice from the Kokoro-82M model by hexgrad (Apache-2.0), which builds on StyleTTS 2 by yl4579, in "
        "the ONNX version by kokoro-onnx (MIT). Not a recording of a person: its authors say it was trained on "
        "permissively licensed and public-domain audio, including Koniwa by tnc (CC BY 3.0) and SIWIS (CC BY 4.0), "
        "and on synthetic speech from other text-to-speech systems; no speaker is named for any voice. TTSNative is "
        "not affiliated with the model's authors."
    ),
)
PIPER = Credit(
    short="Synthetic voice · Piper, public-domain weights",
    full=(
        "Synthetic speech from Bryce Beattie's public-domain Piper voice models for Kristin and Norman. Their author "
        "trained both voices from scratch on public-domain LibriVox audiobooks. TTSNative runs the models locally "
        "using ONNX Runtime and eSpeak NG."
    ),
)
PIPER_RUSSIAN = Credit(
    short="Synthetic voice · Piper, CC0 training data",
    full=(
        "Denis is a synthetic Russian voice from the Piper project. This checkpoint was trained on a CC0 Russian "
        "recording collection published by the Open Home Foundation and fine-tuned from the CC0 Piper rdh base. "
        "TTSNative runs the model locally using ONNX Runtime and eSpeak NG."
    ),
)
CHATTERBOX = Credit(
    short="Synthetic voice · Chatterbox Turbo, MIT",
    full=(
        "Synthetic voice built into Chatterbox Turbo by Resemble AI (MIT); its origin is not documented. Not a "
        "recording of a person. Every clip carries Resemble AI's Perth watermark, which is designed to be inaudible."
    ),
)
CLONED = Credit(
    short="Consented synthetic clone · Chatterbox Turbo, MIT",
    full=(
        "Synthetic speech from Chatterbox Turbo by Resemble AI (MIT), conditioned on a recording made with the "
        "speaker's consent; it is not that recording. Every clip carries Resemble AI's Perth watermark, which is "
        "designed to be inaudible."
    ),
)
DESIGNED = Credit(
    short="Synthetic voice · Qwen3-TTS, Apache-2.0",
    full=(
        "A voice created from a written description using Qwen3-TTS by Alibaba's Qwen team (Apache-2.0). "
        "The generated audition and its text let the local engine reproduce the voice for narration."
    ),
)
BLEND = Credit(
    short="Synthetic blend · Kokoro-82M, Apache-2.0",
    full=f"A weighted mix of built-in Kokoro voices. {KOKORO.full}",
)
