# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify exact word projection and bounded, click-free audio emphasis.

Scope: Omitted words, cast offsets, and gain confined to timed audio samples.
Does NOT belong: Installed-engine playback and export tests (``test_inference.py``).
"""

import numpy as np
import pytest

from ltts.synthesis.emphasis import apply, reading_source, spoken_focus


def test_ignored_occurrence_keeps_the_remaining_word_identity() -> None:
    text = "I said never, never leave."
    prose, focus = reading_source(text, 0, ((14, 19, "moderate"),), ((7, 13),))
    assert prose == "I said never leave."
    assert focus == ((2, "moderate"),)
    prose, focus = reading_source(text, 0, ((7, 12, "moderate"),), ((7, 13),))
    assert prose == "I said never leave."
    assert focus == ()


def test_format_ranges_follow_cast_offsets_and_skip_punctuation_only() -> None:
    text = "the other door?"
    assert reading_source(text, 10, ((14, 19, "subtle"), (24, 25, "moderate")), ()) == (
        text,
        ((1, "subtle"),),
    )
    assert reading_source(text, 10, ((0, 5, "subtle"),), ()) == (text, ())


def test_pronunciation_replacement_uses_only_the_resolved_words() -> None:
    assert spoken_focus("I saw Kael arrive.", "I saw Kay el arrive.", ((2, "subtle"),)) == (
        (2, "subtle"),
        (3, "subtle"),
    )
    assert spoken_focus("I saw Kael arrive.", "I saw Kay el arrive.", ((3, "moderate"),)) == ((4, "moderate"),)
    assert spoken_focus("I saw Kael arrive.", "I noticed a person arrive.", ((1, "subtle"), (2, "moderate"))) == ()
    assert spoken_focus("I saw Kael Kael arrive.", "I saw Kael arrive.", ((2, "moderate"),)) == ()


def test_local_gain_preserves_phrase_edges_and_distinguishes_strengths() -> None:
    rate = 1000
    original = np.full(1200, 0.25, dtype=np.float32)
    words = ((100, 250), (300, 500), (540, 700), (750, 950))
    changed = apply(original, rate, words, ((1, "subtle"), (2, "subtle"), (3, "moderate")), expected_words=4)
    np.testing.assert_array_equal(changed[:300], original[:300])
    np.testing.assert_array_equal(changed[700:750], original[700:750])
    np.testing.assert_array_equal(changed[950:], original[950:])
    assert changed[300] == changed[699] == changed[750] == changed[949] == original[0]
    assert changed[520] == pytest.approx(0.25 * 10 ** (1.5 / 20))
    assert changed[830] == pytest.approx(0.25 * 10 ** (3 / 20))
    assert changed.shape == original.shape


def test_alignment_and_headroom_prevent_false_gain_or_clipping() -> None:
    signal = np.full(200, 0.9, dtype=np.float32)
    focus = ((0, "moderate"),)
    assert apply(signal, 1000, (), focus, expected_words=1) is signal
    assert apply(signal, 1000, ((10, 50),), (), expected_words=1) is signal
    assert np.max(apply(signal, 1000, ((10, 150),), focus, expected_words=1)) == pytest.approx(0.98)
    for value in (0.0, 0.99):
        extreme = np.full(200, value, dtype=np.float32)
        np.testing.assert_array_equal(apply(extreme, 1000, ((10, 150),), focus, expected_words=1), extreme)
