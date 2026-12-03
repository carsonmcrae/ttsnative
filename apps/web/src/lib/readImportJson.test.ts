// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Check that structured file imports are bounded by content, with valid JSON preserved.
 * Scope: Cross-chunk whitespace, Unicode and escapes, and errors for unreadable or excessive data.
 * Does NOT belong: Validation of individual imported formats.
 */
import { expect, it, vi } from 'vitest';
import { readImportJson } from './readImportJson';

const messages = { unreadable: 'Unreadable file.', tooComplex: 'Too much data.' };
const chunkSize = 128 * 1024;

it('reads escaped quotes and multibyte text across chunk boundaries', async () => {
  const escaped = new Blob([' '.repeat(chunkSize - 2), '"\\" quote  with spaces"  \n  ']);
  const unicode = new Blob([' '.repeat(chunkSize - 2), '"é"']);
  await expect(readImportJson(escaped, 50, messages)).resolves.toBe('" quote  with spaces');
  await expect(readImportJson(unicode, 50, messages)).resolves.toBe('é');
});

it('does not join invalid tokens and explains excess JSON content or an unreadable file', async () => {
  await expect(readImportJson(new Blob(['1 2']), 50, messages)).rejects.toThrow(
    messages.unreadable,
  );
  await expect(readImportJson(new Blob(['"1234567"']), 6, messages)).rejects.toThrow(
    messages.tooComplex,
  );
  const missing = new Blob(['"test"']);
  vi.spyOn(missing, 'slice').mockReturnValue({
    arrayBuffer: () => Promise.reject(new Error('cannot read')),
  } as Blob);
  await expect(readImportJson(missing, 50, messages)).rejects.toThrow(messages.unreadable);
});
