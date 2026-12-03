// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Decorate the exact displayed text that is active or ignored by narration.
 * Scope: Splitting into display spans without adding, removing, or changing text.
 * Does NOT belong: Resolving word timing or saving annotations.
 */
import { Fragment } from 'react';
import type { IgnoredRange } from '@/api/types';
import { wordBounds, type ReadingWord } from '@/lib/wordTiming';

export function SentenceWords({
  text,
  word,
  ignored,
}: Readonly<{
  text: string;
  word: ReadingWord | undefined;
  ignored: readonly IgnoredRange[] | undefined;
}>) {
  const wordRange = word ? wordBounds(text, word) : undefined;
  if (!wordRange && !ignored?.length) return text;

  const offsets = new Set([0, text.length, ...(wordRange ?? [])]);
  for (const range of ignored ?? []) {
    offsets.add(range.start);
    offsets.add(range.end);
  }
  const boundaries = [...offsets].sort((a, b) => a - b);
  let ignoredIndex = 0;
  const ranges = ignored ?? [];
  return boundaries.slice(0, -1).map((start, index) => {
    const remaining = text.slice(start, boundaries[index + 1]);
    while ((ranges[ignoredIndex]?.end ?? Infinity) <= start) ignoredIndex += 1;
    const ignoredStart = ranges[ignoredIndex]?.start;
    if (ignoredStart !== undefined && start >= ignoredStart) {
      return (
        <span
          key={start}
          data-ignored-text
          className="line-through decoration-accent decoration-dotted"
        >
          {remaining}
        </span>
      );
    }
    if (wordRange && start >= wordRange[0] && start < wordRange[1]) {
      return (
        <span key={start} className="underline decoration-2" data-active-word="true">
          {remaining}
        </span>
      );
    }
    return <Fragment key={start}>{remaining}</Fragment>;
  });
}
