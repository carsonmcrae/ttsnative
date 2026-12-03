// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the local error reference queue.
 * Scope: Deduplication, retry, storage fallback and safe delivery.
 * Does NOT belong: GitHub navigation or server file rotation.
 */
import { afterEach, expect, it, vi } from 'vitest';
import type { ErrorReport } from '@/lib/errorReports';
import {
  flushErrorReferences,
  forgetVolatileErrorReferences,
  handleErrorJournalStorageChange,
  rememberErrorReference,
} from './errorJournal';

const legacyKey = 'ltts.pendingErrorReferences.v1';
const prefix = 'ltts.pendingErrorReference.v2.';
const first = { id: 'TTS-0123456789abcdef', source: 'page', code: 'unexpected' } as const;
const second = { id: 'TTS-89abcdef01234567', source: 'runtime', code: 'playback_error' } as const;

afterEach(() => {
  forgetVolatileErrorReferences();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
});

it('queues a redacted same-origin record once and flushes it after the server comes back', async () => {
  const privateText = String.raw`C:\Users\example-agent\Private book.txt; token=fixture-secret`;
  const report = { ...first, code: privateText };
  const fetcher = vi
    .fn()
    .mockRejectedValueOnce(new TypeError())
    .mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetcher);
  localStorage.setItem(legacyKey, JSON.stringify([first, second]));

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
  expect(localStorage.getItem(prefix + report.id)).toContain(report.id);
  expect(localStorage.getItem(prefix + report.id)).not.toContain(privateText);

  flushErrorReferences();
  await vi.waitFor(() => expect(localStorage.getItem(legacyKey)).toBeNull());
  expect(localStorage.getItem(prefix + report.id)).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(3);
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
  localStorage.setItem(legacyKey, JSON.stringify([...records, null, { id: 'Bearer synthetic' }]));
  localStorage.setItem(prefix + first.id, JSON.stringify({ report: second, at: 20 }));
  localStorage.setItem(
    prefix + second.id,
    JSON.stringify({ report: { ...second, id: 'private' } }),
  );
  const missingClock = { ...first, id: 'TTS-ffffffffffffffff' };
  const corruptClock = { ...first, id: 'TTS-eeeeeeeeeeeeeeee' };
  localStorage.setItem(prefix + missingClock.id, JSON.stringify({ report: missingClock }));
  localStorage.setItem(
    prefix + corruptClock.id,
    `{"report":${JSON.stringify(corruptClock)},"at":1e999}`,
  );
  const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', fetcher);
  flushErrorReferences();
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(16));
  expect(fetcher.mock.calls.at(-1)?.[1]?.body).toContain(missingClock.id);
  await Promise.resolve();
  expect(localStorage.getItem(legacyKey)).toContain(records.at(-1)!.id);
});

it('skips a missing backlog or one with an invalid shape', () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  flushErrorReferences();
  localStorage.setItem(legacyKey, '{corrupt');
  flushErrorReferences();
  expect(fetcher).not.toHaveBeenCalled();
});

it('keeps an in-memory reference when browser storage is disabled', async () => {
  const store = {
    getItem: vi.fn(() => {
      throw new Error('Storage disabled');
    }),
    setItem: vi.fn(() => {
      throw new Error('Storage disabled');
    }),
  };
  vi.stubGlobal('localStorage', store);
  const fetcher = vi
    .fn()
    .mockRejectedValueOnce(new TypeError())
    .mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetcher);
  rememberErrorReference({ ...second });
  rememberErrorReference({ ...second });
  expect(fetcher).toHaveBeenCalledOnce();
  await Promise.resolve();
  flushErrorReferences();
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
});

it('leaves another tab’s unrelated write intact when acknowledging an older request', async () => {
  let acknowledge: (value: Response) => void = () => undefined;
  const fetcher = vi.fn(
    () =>
      new Promise<Response>((resolve) => {
        acknowledge = resolve;
      }),
  );
  vi.stubGlobal('fetch', fetcher);
  rememberErrorReference({ ...first });

  // A different tab stores another reference while the older request is awaiting its reply.
  localStorage.setItem(prefix + second.id, JSON.stringify({ report: second, at: Date.now() }));
  acknowledge(new Response(null, { status: 204 }));
  await vi.waitFor(() => expect(localStorage.getItem(prefix + first.id)).toBeNull());
  expect(localStorage.getItem(prefix + second.id)).toContain(second.id);
  expect(fetcher).toHaveBeenCalledOnce();
});

it('retains only the most recent entries across legacy and per-reference storage', async () => {
  const all = Array.from({ length: 20 }, (_, at) => {
    const id = `TTS-${at.toString(16).padStart(16, '0')}`;
    localStorage.setItem(prefix + id, JSON.stringify({ report: { ...first, id }, at }));
    return id;
  });
  const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', fetcher);
  flushErrorReferences();
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(16));
  for (const id of all.slice(0, 4)) expect(localStorage.getItem(prefix + id)).toBeNull();
  expect(localStorage.getItem(prefix + all.at(-1))).toContain(all.at(-1));
});

it('skips a scheduled entry another tab has already acknowledged', async () => {
  let acknowledge: (value: Response) => void = () => undefined;
  const fetcher = vi.fn(
    () =>
      new Promise<Response>((resolve) => {
        acknowledge = resolve;
      }),
  );
  vi.stubGlobal('fetch', fetcher);
  rememberErrorReference({ ...first });
  rememberErrorReference({ ...second });
  rememberErrorReference({ ...second });
  expect(fetcher).toHaveBeenCalledOnce();
  localStorage.removeItem(prefix + second.id);
  acknowledge(new Response(null, { status: 204 }));
  await vi.waitFor(() => expect(localStorage.getItem(prefix + first.id)).toBeNull());
  expect(fetcher).toHaveBeenCalledOnce();
});

it('coalesces a reconnect while an earlier request is still outstanding', async () => {
  let failFetch: () => void = () => undefined;
  const fetcher = vi
    .fn()
    .mockReturnValueOnce(
      new Promise<Response>((_, reject) => {
        failFetch = () => reject(new TypeError());
      }),
    )
    .mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetcher);
  rememberErrorReference({ ...first });
  flushErrorReferences();
  flushErrorReferences();
  expect(fetcher).toHaveBeenCalledOnce();
  failFetch();
  await vi.waitFor(() => expect(localStorage.getItem(prefix + first.id)).toBeNull());
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('replays a quota-full record from the current tab instead of losing it', async () => {
  localStorage.setItem(legacyKey, JSON.stringify([first]));
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
  });
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetcher);
  try {
    rememberErrorReference({ ...first });
    expect(localStorage.getItem(prefix + first.id)).toBeNull();
    localStorage.removeItem(legacyKey);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    flushErrorReferences();
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    flushErrorReferences();
    await Promise.resolve();
    expect(fetcher).toHaveBeenCalledTimes(2);
  } finally {
    vi.restoreAllMocks();
  }
});

it('discards the in-tab fallback only when the local storage area is cleared', async () => {
  vi.useFakeTimers();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
  });
  const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', fetcher);
  try {
    rememberErrorReference({ ...first });
    await vi.advanceTimersByTimeAsync(0);

    handleErrorJournalStorageChange({ key: null, storageArea: sessionStorage });
    handleErrorJournalStorageChange({ key: 'app.theme', storageArea: localStorage });
    flushErrorReferences();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).toHaveBeenCalledTimes(2);

    handleErrorJournalStorageChange({ key: null, storageArea: localStorage });
    flushErrorReferences();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).toHaveBeenCalledTimes(2);
  } finally {
    vi.restoreAllMocks();
  }
});

it('ignores the storage event when accessing local storage itself is forbidden', () => {
  const storageArea = localStorage;
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')!;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new DOMException('Storage inaccessible', 'SecurityError');
    },
  });
  try {
    expect(() => handleErrorJournalStorageChange({ key: null, storageArea })).not.toThrow();
  } finally {
    Object.defineProperty(globalThis, 'localStorage', descriptor);
  }
});

it('honors Retry-After with one deferred flush and does not recreate cleared storage', async () => {
  vi.useFakeTimers();
  const throttled = new Response(null, { status: 429, headers: { 'Retry-After': '2' } });
  const fetcher = vi.fn().mockResolvedValueOnce(throttled).mockResolvedValueOnce(throttled);
  vi.stubGlobal('fetch', fetcher);
  rememberErrorReference({ ...first });
  await vi.advanceTimersByTimeAsync(0);
  flushErrorReferences();
  rememberErrorReference({ ...second });
  await vi.advanceTimersByTimeAsync(1999);
  expect(fetcher).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  expect(fetcher).toHaveBeenCalledTimes(2);

  localStorage.clear();
  await vi.advanceTimersByTimeAsync(4000);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(localStorage.length).toBe(0);
});

it('does not poll without a valid retry interval or for unrelated delivery failures', async () => {
  vi.useFakeTimers();
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValue(new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', fetcher);
  rememberErrorReference({ ...first });
  await vi.advanceTimersByTimeAsync(30_000);
  expect(fetcher).toHaveBeenCalledOnce();
  flushErrorReferences();
  await vi.advanceTimersByTimeAsync(30_000);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(localStorage.getItem(prefix + first.id)).toContain(first.id);
});

it('lets a stuck journal post expire so it does not block later reference delivery', async () => {
  vi.useFakeTimers();
  const fetcher = vi
    .fn()
    .mockImplementationOnce(
      (_: string, { signal }: RequestInit) =>
        new Promise<Response>((_, reject) => {
          signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        }),
    )
    .mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetcher);
  rememberErrorReference({ ...first });
  rememberErrorReference({ ...second });
  expect(fetcher).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(localStorage.getItem(prefix + second.id)).toBeNull();
  expect(localStorage.getItem(prefix + first.id)).toContain(first.id);
});

it('resumes persisted reports after a new session has no in-memory queue', async () => {
  const unavailable = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', unavailable);
  rememberErrorReference({ ...first });
  await vi.waitFor(() => expect(unavailable).toHaveBeenCalledOnce());
  forgetVolatileErrorReferences();

  vi.resetModules();
  const restarted = await import('./errorJournal');
  const available = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', available);
  restarted.flushErrorReferences();
  await vi.waitFor(() => expect(localStorage.getItem(prefix + first.id)).toBeNull());
  expect(available).toHaveBeenCalledOnce();
});
