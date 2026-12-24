// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify Simple TTS sentence boundaries and cursor offsets.
 * Scope: Soft wraps, paragraphs, Unicode and preview request limits.
 * Does NOT belong: Audio transport and voice selection.
 */
import { expect, it } from 'vitest';
import { speechChunks, textFromPosition } from './simplePlayback';

it('keeps the last wrapped sentence together across the preview limit', () => {
  const text = `All 60 pending change declarations are preserved. Desktop gains native safety checks and shares
the updated Reader and Writing Desk with the host browser. Paired phones use supported Reader
capabilities under existing LAN controls. The website gates unreleased feature claims and retains
the published download policy. User guides, acceptance checklists and automation dispositions
are recorded in the branch.`;
  const last =
    'User guides, acceptance checklists and automation dispositions are recorded in the branch.';
  expect(speechChunks(text)).toEqual([
    text.slice(0, text.indexOf('User guides')).replaceAll('\n', ' ').trim(),
    last,
  ]);
  expect(textFromPosition(text, text.indexOf('recorded'), true)).toBe(
    text.slice(text.indexOf('User guides')),
  );
  expect(speechChunks('First. Second.', true)).toEqual(['First.', 'Second.']);
});

it('fits long input into preview limits without dropping non-BMP characters or spoken words', () => {
  expect(speechChunks(' \n\t ')).toEqual([]);
  const text = 'First\n\n' + 'hello world '.repeat(29) + '📘'.repeat(880) + ' end';
  const chunks = speechChunks(text);
  expect(chunks.every((chunk) => Array.from(chunk).length <= 400)).toBe(true);
  expect(chunks.join('').replaceAll(/\s/g, '')).toBe(text.replaceAll(/\s/g, ''));
  expect(speechChunks('One' + ' '.repeat(840) + 'Two')).toEqual(['One', 'Two']);
  expect(speechChunks('a'.repeat(240) + ' b')).toEqual(['a'.repeat(240) + ' b']);
});

it('keeps Windows cursor offsets and respects blank lines', () => {
  const paragraph = 'Some wrapped\r\nwords.\r\nMore words.';
  const text = 'Opening\r\n\r\n' + paragraph;
  expect(textFromPosition(text, text.indexOf('words'), true)).toBe(paragraph);
  expect(speechChunks(text, true)).toEqual(['Opening', 'Some wrapped  words.', 'More words.']);
});
