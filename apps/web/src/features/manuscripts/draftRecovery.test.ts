// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the browser recovery buffer keeps independent editing windows intact.
 * Scope: Reading damaged entries, retaining valid drafts, and unavailable storage.
 * Does NOT belong: Server snapshot retention or visual editor behavior.
 */
import { afterEach, expect, it, vi } from 'vitest';
import { clearRecovery, keepRecovery, newestRecovery, recoveryKey } from './draftRecovery';
import {
  CHAPTER_LIMIT,
  CHAPTER_TEXT_LIMIT,
  TITLE_LIMIT,
  type ManuscriptWrite,
} from './manuscriptData';

const ID = 'a'.repeat(32);
const CHAPTER = { id: 'b'.repeat(32), title: 'Spring', text: 'The river is rising.' };
const DRAFT = { revision: 3, title: 'Downstream', author: 'A Reader', chapters: [CHAPTER] };

afterEach(() => {
  localStorage.clear();
});

it('finds the newest valid copy for a manuscript without touching other entries', () => {
  const first = recoveryKey(ID);
  const second = recoveryKey(ID);
  const clock = vi.spyOn(Date, 'now').mockReturnValue(10);
  expect(first).not.toBe(second);
  expect(keepRecovery(first, DRAFT)).toBe(true);
  clock.mockReturnValue(20);
  expect(keepRecovery(second, { ...DRAFT, title: 'At Flood Stage' }, true)).toBe(true);
  clock.mockReturnValue(30);
  expect(keepRecovery(recoveryKey('c'.repeat(32)), DRAFT)).toBe(true);
  const damaged = recoveryKey(ID);
  localStorage.setItem(damaged, '{ incomplete');
  localStorage.setItem(recoveryKey(ID), '');

  expect(newestRecovery(ID)).toMatchObject({
    key: second,
    updated: 20,
    draft: { title: 'At Flood Stage' },
    protectPrevious: true,
  });
  clearRecovery(second);
  expect(newestRecovery(ID)).toEqual({ key: first, updated: 10, draft: DRAFT });
  expect(localStorage.getItem(damaged)).toBe('{ incomplete');
});

it('ignores invalid recovered data and keeps a prior usable draft when the buffer is too large', () => {
  const saved = recoveryKey(ID);
  expect(keepRecovery(saved, DRAFT)).toBe(true);
  const invalidChapters: unknown[] = [
    null,
    7,
    { title: 'No ID', text: 'Text' },
    { ...CHAPTER, id: 4 },
    { ...CHAPTER, id: 'invalid' },
    { id: CHAPTER.id, text: 'No chapter title' },
    { ...CHAPTER, title: 4 },
    { ...CHAPTER, title: 'a'.repeat(TITLE_LIMIT + 1) },
    { id: CHAPTER.id, title: 'No body' },
    { ...CHAPTER, text: 4 },
    { ...CHAPTER, text: 'a'.repeat(CHAPTER_TEXT_LIMIT + 1) },
  ];
  const invalidDrafts: unknown[] = [
    undefined,
    null,
    ...[
      { revision: '1' },
      { revision: 1.5 },
      { revision: 0 },
      { title: 7 },
      { title: 'a'.repeat(TITLE_LIMIT + 1) },
      { author: 7 },
      { author: 'a'.repeat(TITLE_LIMIT + 1) },
      { chapters: null },
      { chapters: [] },
      { chapters: Array.from({ length: CHAPTER_LIMIT + 1 }, () => CHAPTER) },
      ...invalidChapters.map((chapter) => ({ chapters: [chapter] })),
    ].map((fields) => ({ ...DRAFT, ...fields })),
  ];
  for (const draft of invalidDrafts) {
    localStorage.setItem(recoveryKey(ID), JSON.stringify({ updated: 1e13, draft }));
  }
  localStorage.setItem(recoveryKey(ID), JSON.stringify({ updated: 'tomorrow', draft: DRAFT }));
  const tooLarge = 'x'.repeat(4_500_001);
  localStorage.setItem(recoveryKey(ID), tooLarge);
  const newCopy: ManuscriptWrite = { ...DRAFT, chapters: [{ ...CHAPTER, text: tooLarge }] };
  expect(keepRecovery(saved, newCopy)).toBe(false);
  expect(newestRecovery(ID)).toMatchObject({ key: saved, draft: DRAFT });
});

it('reports storage denial without throwing during editing or cleanup', () => {
  const unavailable = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new DOMException('Storage blocked', 'SecurityError');
  });
  const key = recoveryKey(ID);
  try {
    expect(newestRecovery(ID)).toBeNull();
    expect(keepRecovery(key, DRAFT)).toBe(false);
    expect(() => clearRecovery(key)).not.toThrow();
  } finally {
    unavailable.mockRestore();
  }
});
