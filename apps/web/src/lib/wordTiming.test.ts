// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify measured word timing input and written-word positions.
 * Scope: Malformed input, gaps, boundaries and sentences that cannot be aligned safely.
 * Does NOT belong: Media element playback or server timing generation.
 */
import { describe, expect, it } from 'vitest';
import { readWordTimes, readingWord, wordBounds } from './wordTiming';

describe('word timings', () => {
  it.each([
    null,
    'x'.repeat(4097),
    'not JSON',
    'null',
    '[]',
    JSON.stringify(Array.from({ length: 121 }, () => [0, 2])),
    '[1]',
    '[[1]]',
    '[[null, 2]]',
    '[[1, 2.5]]',
    '[[0, 2], [1, 4]]',
    '[[0, 0]]',
  ])('ignores absent or invalid data', (input) => {
    expect(readWordTimes(input)).toBeUndefined();
  });

  it('maps the media time to a visible word through punctuation and pauses', () => {
    const times = readWordTimes('[[30,200],[300,450]]');
    const word = readingWord(times, 0.3)!;
    expect(word).toEqual({ index: 1, count: 2 });
    expect(wordBounds('“Hello” — there!', word)).toEqual([10, 16]);
    expect(wordBounds('“Hello”', word)).toBeUndefined();
    expect(wordBounds('Good day', { index: 4, count: 2 })).toBeUndefined();
    expect(readingWord(times, 0.21)).toBeUndefined();
    expect(readingWord(times, 0.51)).toBeUndefined();
    expect(readingWord(undefined, 0.03)).toBeUndefined();
  });
});
