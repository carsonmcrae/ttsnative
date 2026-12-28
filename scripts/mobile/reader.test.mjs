// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Check mobile book safety and progression without native SDKs.
 * Scope: Real portable copies, lossless offsets, long passages and invalid input.
 * Does NOT belong: Browser and device-specific speech callbacks.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  passages,
  locate,
  copyFromFile,
  portable,
  newBook,
  maxText,
  boundedRate,
} from '../../apps/mobile/src/reader.ts';
test('reader copies preserve text, cursor and bookmarks, never replace a local ID', () => {
  const text = '# Arrival\r\n\nA ship. An island! 小船。';
  const rows = passages(text);
  assert.deepEqual(
    rows.map((r) => r.words),
    ['# Arrival', 'A ship.', 'An island!', '小船。'],
  );
  assert.equal(rows[0]?.heading, true);
  const book = { ...newBook(text, '  Voyage '), cursor: text.indexOf('An island'), marks: [0, 11] };
  const copy = copyFromFile(portable(book));
  assert.notEqual(copy.id, book.id);
  assert.deepEqual({ ...copy, id: book.id }, book);
  assert.equal(locate(rows, copy.cursor), 2);
  assert.equal(locate(rows, -1), 0);
});
test('reject damaged, oversized and unsupported reader copies', () => {
  const copy = JSON.parse(portable(newBook('text', '')));
  for (const invalid of [
    { marks: [5] },
    { cursor: -1 },
    { format: 'future' },
    { text: 0 },
    { marks: 42 },
    { cursor: 1.2 },
  ]) {
    assert.throws(() => copyFromFile(JSON.stringify({ ...copy, ...invalid })));
  }
  for (const text of ['\r\n', 'x'.repeat(maxText + 1), 'a\0b'])
    assert.throws(() => newBook(text, ''));
  assert.throws(() => copyFromFile('{'));
});
test('long lines stay bounded at Unicode character boundaries, including emoji', () => {
  for (const text of [
    'a'.repeat(649) + '🎤'.repeat(520),
    'abc '.repeat(260),
    '\n!!!\n…',
    'x'.repeat(650),
  ]) {
    const rows = passages(text);
    assert.ok(rows.every((r) => r.words.length <= 650 && text.startsWith(r.words, r.offset)));
    assert.equal(
      rows
        .map((r) => r.words.trim())
        .join('')
        .replaceAll(' ', ''),
      text.replace(/\s/g, ''),
    );
  }
  assert.deepEqual([NaN, 0, 1.5, 9].map(boundedRate), [1, 0.5, 1.5, 2]);
});
