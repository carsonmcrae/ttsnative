// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify phone navigation over large books and multi-part chapter titles.
 * Scope: Passage indexes, offsets, adjacent chapters and Unicode text excerpts.
 * Does NOT belong: Native device callbacks or billing simulation.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { passages } from '../../apps/mobile/src/reader.ts';
import {
  adjacentChapters,
  bookmarks,
  excerpt,
  positions,
} from '../../apps/mobile/src/navigation.ts';

test('chapter jumps use the first passage on each heading line and skip the current chapter', () => {
  const rows = passages(
    'Intro.\n# First. With a subtitle!\nBody.\n## ' + 'a'.repeat(680) + '\n# Third',
  );
  const chapters = positions(rows, (row) => row.heading);
  assert.deepEqual(chapters, [1, 4, 6]);
  assert.deepEqual(adjacentChapters(chapters, 0), { previous: undefined, next: 1 });
  assert.deepEqual(adjacentChapters(chapters, 5), { previous: 1, next: 6 });
  assert.deepEqual(adjacentChapters(chapters, 6), { previous: 4, next: undefined });
  assert.deepEqual(adjacentChapters([], 0), { previous: undefined, next: undefined });
});

test('all ten thousand allowed bookmark offsets are reachable in reading order', () => {
  const rows = passages('An example sentence.\n'.repeat(20000));
  const indexes = Array.from({ length: 10000 }, (_, n) => 2 * n + 1);
  const marks = indexes.map((i) => rows[i]?.offset ?? -1).reverse();
  assert.deepEqual(bookmarks(rows, marks), indexes);
  assert.deepEqual(bookmarks(rows, undefined), []);
});

test('long search results show the matching text without splitting a surrogate pair', () => {
  const passage = 'x' + '🎤'.repeat(80) + 'Needle' + '🎤'.repeat(100);
  const shown = excerpt(passage, 'needle');
  assert.match(shown, /Needle/);
  assert.ok(shown.startsWith('…') && shown.endsWith('…'));
  assert.equal(Buffer.from(shown).toString(), shown);
  assert.equal(Buffer.from(excerpt(passage, '')).toString(), excerpt(passage, ''));
});
