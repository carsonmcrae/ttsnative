// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Read bounded word timings from narration audio and map them to the displayed sentence.
 * Scope: Millisecond interval validation and selection of a written word at the media clock.
 * Does NOT belong: Synthesis, playback control or approximate timing.
 */

export type WordTime = readonly [start: number, end: number];

export function readWordTimes(header: string | null): readonly WordTime[] | undefined {
  if (!header || header.length > 4096) return undefined;
  try {
    const decoded: unknown = JSON.parse(header);
    if (!Array.isArray(decoded) || decoded.length === 0 || decoded.length > 120) return undefined;
    const words: WordTime[] = [];
    let previous = 0;
    for (const interval of decoded) {
      if (!Array.isArray(interval) || interval.length !== 2) return undefined;
      const [start, end] = interval as [number, number];
      if (
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        start < previous ||
        end <= start
      ) {
        return undefined;
      }
      words.push([start, end]);
      previous = end;
    }
    return words;
  } catch {
    return undefined;
  }
}

export interface ReadingWord {
  index: number;
  count: number;
}

export function readingWord(
  times: readonly WordTime[] | undefined,
  seconds: number,
): ReadingWord | undefined {
  if (!times) return undefined;
  const clock = seconds * 1000;
  const index = times.findIndex(([start, end]) => clock >= start && clock < end);
  return index < 0 ? undefined : { index, count: times.length };
}

export function wordBounds(text: string, word: ReadingWord): readonly [number, number] | undefined {
  const words = [...text.matchAll(/\S+/gu)].filter(([token]) => /\p{L}/u.test(token));
  const match = words[word.index];
  if (words.length !== word.count || !match) return undefined;
  return [match.index, match.index + match[0].length];
}
