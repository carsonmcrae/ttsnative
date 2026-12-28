# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Make quiet synthesised voices easier to hear without changing their timing.

Scope: One gain per spoken piece, with short, smooth reductions for isolated peaks. This
runs before effects, room tone, fades and pauses so a deliberately quiet aside stays quiet.
Does NOT belong: Microphone recordings, imported media, the device mixer or music.
"""

from __future__ import annotations

import math

import numpy as np

from ltts.audio import Float32Array
from ltts.errors import SynthesisError

TARGET_RMS = 10 ** (-18 / 20)
MAX_GAIN = 10 ** (6 / 20)
PEAK = 10 ** (-1 / 20)
BOOST_PEAK = 10 ** (-3.1 / 20)  # Keep 3 dB of mix headroom plus a margin for PCM conversion.
FLOOR = 10 ** (-45 / 20)


def _speech_gain(samples: Float32Array, frame: int) -> float:
    """Estimate active speech power in 10 ms frames, ignoring pauses and low background noise."""
    count = samples.size // frame
    if count < 3:
        return 1.0
    frames = samples[: count * frame].reshape(count, frame)
    power = np.mean(np.square(frames, dtype=np.float64), axis=1)
    # Gate 30 dB below a strong frame. A single stray peak must not set the threshold.
    gate = max(FLOOR**2, float(np.percentile(power, 95)) * 0.001)
    active = power >= gate
    if np.count_nonzero(active) < 3:
        return 1.0
    mean_power = float(np.mean(power[active]))
    if mean_power >= TARGET_RMS**2:
        return 1.0
    # Voiced speech has correlated adjacent samples. Leave broadband hiss, isolated
    # impulses and DC alone even if they are loud enough to cross the energy gate.
    voiced = frames[active].astype(np.float64)
    voiced -= voiced.mean(axis=1, keepdims=True)
    if np.mean(voiced[:, 1:] * voiced[:, :-1]) < 0.3 * mean_power:
        return 1.0
    return min(MAX_GAIN, TARGET_RMS / math.sqrt(mean_power))


def _scale(samples: Float32Array, gain: float) -> Float32Array:
    return samples if gain == 1.0 else samples * np.float32(gain)


def level_speech(samples: Float32Array, rate: int) -> Float32Array:
    """Lift quiet speech by at most 6 dB while reserving headroom for the mix."""
    if not samples.size:
        return samples
    magnitude = np.abs(samples)
    peak = float(np.max(magnitude))
    if not math.isfinite(peak):
        raise SynthesisError("The engine returned invalid audio for this passage.", code="synthesis_invalid_audio")

    frame = max(rate // 100, 2)
    wanted = _speech_gain(samples, frame)
    ceiling = PEAK if wanted == 1.0 else BOOST_PEAK
    safe = ceiling / max(peak, FLOOR)
    if wanted == 1.0 or wanted <= safe:
        return _scale(samples, min(wanted, safe))

    # A few hard consonants can already reach the ceiling. Limit the sustained gain
    # so at most 5% of the audible frames need local peak protection. Include the tail.
    peaks = np.maximum.reduceat(magnitude, np.arange(0, samples.size, frame)).astype(np.float64)
    limits = ceiling / np.maximum(peaks, FLOOR)
    rare = int(np.count_nonzero(peaks >= FLOOR)) // 20
    gain = min(wanted, float(np.partition(limits, rare)[rare]))
    if gain <= safe:
        return _scale(samples, gain)

    # Both ends of each frame obey its peak limit. A half-cosine between them gives
    # up to 10 ms of lookahead and release with no hard clipping or output delay.
    bounds = np.minimum(gain, limits)
    edges = np.minimum(np.r_[gain, bounds], np.r_[bounds, gain])
    ramp = 0.5 - 0.5 * np.cos(np.pi * np.arange(frame) / frame)
    envelope = edges[:-1, None] + np.diff(edges)[:, None] * ramp
    return np.asarray(samples * envelope.ravel()[: samples.size], dtype=np.float32)
