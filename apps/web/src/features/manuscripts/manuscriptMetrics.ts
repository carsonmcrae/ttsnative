// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Estimate chapter length without parsing or loading every chapter into an editor.
 * Scope: Reusable outline word counts and the active chapter’s writing statistics.
 * Does NOT belong: Saved manuscript metadata, inference estimates or export.
 */
import type { ManuscriptChapter } from './manuscriptData';

const cache = new WeakMap<
  ManuscriptChapter,
  { words: number; characters: number; minutes: number }
>();
const word = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;

export function chapterMetrics(chapter: ManuscriptChapter) {
  const previous = cache.get(chapter);
  if (previous) return previous;
  const words = chapter.text.match(word)?.length ?? 0;
  const metrics = {
    words,
    characters: chapter.text.length,
    minutes: Math.ceil(words / 220),
  };
  cache.set(chapter, metrics);
  return metrics;
}
