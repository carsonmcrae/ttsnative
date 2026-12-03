// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the local error reference queue.
 * Scope: Deduplication, retry, storage fallback and safe delivery.
 * Does NOT belong: GitHub navigation or server file rotation.
 */
import { afterEach, expect, it, vi } from 'vitest';
import type { ErrorReport } from '@/lib/errorReports';
import { flushErrorReferences, rememberErrorReference } from './errorJournal';

const key = 'ltts.pendingErrorReferences.v1';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.removeItem(key);
});

it('queues a redacted same-origin record once and flushes it after the server comes back', async () => {
  const privateText = String.raw`C:\Users\example-agent\Private book.txt; token=fixture-secret`;
  const report = { id: 'TTS-0123456789abcdef', source: 'page', code: privateText } as const;
  const fetcher = vi
    .fn()
    .mockRejectedValueOnce(new TypeError())
    .mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetcher);
  localStorage.setItem(key, JSON.stringify([{ ...report, code: 'unexpected' }]));

  rememberErrorReference(report);
  rememberErrorReference(report);
  expect(fetcher).toHaveBeenCalledExactlyOnceWith(
    '/api/system/error-references',
    expect.objectContaining({
      body: JSON.stringify({ ...report, code: 'unexpected' }),
      credentials: 'same-origin',
      mode: 'same-origin',
      redirect: 'error',
    }),
  );
  await Promise.resolve();
  expect(localStorage.getItem(key)).toContain(report.id);
  expect(JSON.parse(localStorage.getItem(key)!)).toHaveLength(1);
  expect(localStorage.getItem(key)).not.toContain(privateText);

  flushErrorReferences();
  await vi.waitFor(() => expect(localStorage.getItem(key)).toBe('[]'));
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('ignores invalid stored IDs and sends only a bounded backlog', async () => {
  const records = Array.from(
    { length: 30 },
    (_, index) =>
      ({
        id: `TTS-${index.toString(16).padStart(16, '0')}`,
        source: 'runtime',
        code: 'playback_error',
      }) satisfies ErrorReport,
  );
  localStorage.setItem(key, JSON.stringify([...records, null, { id: 'Bearer synthetic' }]));
  const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', fetcher);
  flushErrorReferences();
  expect(fetcher).toHaveBeenCalledTimes(14);
  expect(fetcher.mock.calls.at(-1)?.[1]?.body).toContain(records.at(-1)!.id);
  await Promise.resolve();
  expect(localStorage.getItem(key)).toContain(records.at(-1)!.id);
});

it('skips a missing backlog or one with an invalid shape', () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  flushErrorReferences();
  localStorage.setItem(key, '{}');
  flushErrorReferences();
  expect(fetcher).not.toHaveBeenCalled();
});

it('still sends only one local write when storage is unavailable', async () => {
  const store = {
    getItem: vi.fn(() => {
      throw new Error('Storage disabled');
    }),
    setItem: vi.fn(() => {
      throw new Error('Storage disabled');
    }),
  };
  vi.stubGlobal('localStorage', store);
  const done = Promise.resolve(new Response(null, { status: 204 }));
  const fetcher = vi.fn().mockReturnValue(done);
  vi.stubGlobal('fetch', fetcher);
  const report = { id: 'TTS-89abcdef01234567', source: 'runtime', code: 'playback_error' } as const;
  rememberErrorReference(report);
  rememberErrorReference({ ...report });
  expect(fetcher).toHaveBeenCalledOnce();
  await done;
});
