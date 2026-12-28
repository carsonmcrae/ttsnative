// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Find passages and chapter boundaries without changing the book.
 * Scope: Indexes into existing speech rows, in reading order.
 * Does NOT belong: Editing bookmark offsets or writing a portable copy.
 */

import type { Passage } from './reader.ts';

export function positions(rows: Passage[], test: (passage: Passage) => boolean) {
  const hits: number[] = [];
  rows.forEach((row, index) => {
    if (test(row)) hits.push(index);
  });
  return hits;
}

export function bookmarks(rows: Passage[], offsets: number[] | undefined) {
  if (!offsets?.length) return [];
  const marks = new Set(offsets);
  return positions(rows, (row) => marks.has(row.offset));
}

export function adjacentChapters(chapters: number[], current: number) {
  // Find the first chapter after the current passage. The preceding chapter starts here or earlier.
  let left = 0;
  let right = chapters.length;
  while (left < right) {
    const middle = Math.floor((left + right) / 2);
    if (chapters[middle]! > current) right = middle;
    else left = middle + 1;
  }
  return { previous: chapters[left - 2], next: chapters[left] };
}

export function excerpt(words: string, needle: string) {
  if (words.length <= 90) return words;
  const match = words.toLowerCase().indexOf(needle);
  const start = Math.max(0, match - 24);
  const end = Math.min(words.length, Math.max(start + 90, match + needle.length));
  const text = words.slice(start, end).replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/gu, '');
  return (start ? '…' : '') + text + (end < words.length ? '…' : '');
}
