// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Edge cases of the API client and the query hooks that screens rarely reach.
 * Scope: Error bodies without an error object, aborted requests, unreadable audio headers, plain
 *   errors, disabled queries without ids, engine-install polling and installs without an option.
 * Does NOT belong: The common request/response paths (lib.test.ts) or screen behaviour.
 */
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '@/app/App';
import { documentDetail, json, kokoro, mockApi, sectionText } from '@/test/render';
import { api, describeError, prepareAudio } from './client';
import { useDocument, useEngines, useInstallEngine, useSection } from './queries';

afterEach(() => vi.unstubAllGlobals());

function wrapper({ children }: Readonly<{ children: ReactNode }>) {
  const client = createQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe('api client edge cases', () => {
  it('reports an HTTP error when the JSON body has no error object', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({ detail: 'nope' }, 409)),
    );
    await expect(api('/api/x')).rejects.toMatchObject({
      code: 'http_error',
      message: 'The server answered 409.',
    });
  });

  it('times out a stalled request without resubmitting it', async () => {
    const fetch = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal!.addEventListener('abort', () => reject(init.signal!.reason));
        }),
    );
    vi.stubGlobal('fetch', fetch);
    const request = api('/api/x', { method: 'POST', timeoutMs: 10 });
    await expect(request).rejects.toMatchObject({ status: 408, code: 'request_timeout' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('lets aborted requests through unchanged', async () => {
    const abort = new DOMException('stopped', 'AbortError');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(abort)),
    );
    await expect(api('/api/x')).rejects.toBe(abort);
  });

  it('lets a cancellation during JSON reading through without reporting a malformed response', async () => {
    const abort = new AbortController();
    const response = new Response(
      new ReadableStream({
        start(stream) {
          abort.signal.addEventListener('abort', () => stream.error(abort.signal.reason), {
            once: true,
          });
        },
      }),
    );
    const read = vi.spyOn(response, 'json');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      mockApi({ 'GET /api/x': response });
      const pending = api('/api/x', { signal: abort.signal });
      await waitFor(() => expect(read).toHaveBeenCalledOnce());
      abort.abort();
      await expect(pending).rejects.toBe(abort.signal.reason);
      expect(log).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });

  it('reports malformed successful responses without logging the body', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      mockApi({ 'GET /api/x': new Response('Private malformed value') });
      await expect(api('/api/x')).rejects.toThrow();
      expect(log).toHaveBeenCalledExactlyOnceWith(
        '[TTSNative] Operation failed',
        expect.objectContaining({ source: 'http', code: 'invalid_response' }),
      );
      expect(JSON.stringify(log.mock.calls)).not.toContain('Private malformed value');
    } finally {
      log.mockRestore();
    }
  });

  it('treats an unreadable duration as zero and tolerates a failed body cancel', async () => {
    const response = {
      ok: true,
      status: 200,
      headers: new Headers({ 'X-Audio-Duration': 'soon' }),
      body: { cancel: () => Promise.reject(new Error('already closed')) },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => response),
    );
    await expect(prepareAudio('/api/a')).resolves.toEqual({ url: '/api/a', duration: 0 });
  });

  it('describes plain errors by their message', () => {
    expect(describeError(new Error('Disk full.'))).toBe('Disk full.');
  });

  it('returns the measured word intervals from prepared segment audio', async () => {
    mockApi({
      'GET /api/a': () =>
        new Response('audio', {
          headers: {
            'X-Audio-Duration': '1.25',
            'X-Audio-Url': '/api/cached.wav',
            'X-Word-Timings': '[[50,360],[370,1020]]',
          },
        }),
    });
    await expect(prepareAudio('/api/a')).resolves.toEqual({
      url: '/api/cached.wav',
      duration: 1.25,
      wordTimes: [
        [50, 360],
        [370, 1020],
      ],
    });
  });
});

describe('query hooks', () => {
  it('stays idle without a document id or section index', () => {
    const { fetchMock } = mockApi({});
    const document = renderHook(() => useDocument(undefined), { wrapper });
    const section = renderHook(() => useSection(undefined, undefined), { wrapper });
    expect(document.result.current.fetchStatus).toBe('idle');
    expect(section.result.current.fetchStatus).toBe('idle');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('cancels an abandoned section while reusing a completed section', async () => {
    const book = documentDetail();
    const path = `/api/documents/${book.id}/sections`;
    const chapter = sectionText(book, 1);
    const { calls, fetchMock } = mockApi({
      [`GET ${path}/0`]: (_url: URL, { signal }: RequestInit) =>
        new Promise<never>((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
        }),
      [`GET ${path}/1`]: chapter,
    });
    const { result, rerender } = renderHook((index: number) => useSection(book.id, index), {
      initialProps: 0,
      wrapper,
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const abandoned = fetchMock.mock.calls[0]?.[1]?.signal;

    rerender(1);
    expect(abandoned?.aborted).toBe(true);
    await waitFor(() => expect(result.current.data).toEqual(chapter));

    rerender(0);
    rerender(1);
    expect(result.current.data).toEqual(chapter);
    expect(calls.filter((call) => call.path === `${path}/1`)).toHaveLength(1);
  });

  it('polls engines while one is installing', async () => {
    let calls = 0;
    mockApi({
      'GET /api/engines': () => [kokoro({ status: ++calls < 2 ? 'installing' : 'ready' })],
    });
    const { result } = renderHook(() => useEngines(), { wrapper });
    await waitFor(() => expect(result.current.data?.[0]?.status).toBe('installing'));
    await waitFor(() => expect(result.current.data?.[0]?.status).toBe('ready'), {
      timeout: 3000,
    });
  });

  it('installs the default option when none is chosen', async () => {
    const { calls } = mockApi({ 'POST /api/engines/': { id: 'j' } });
    const { result } = renderHook(() => useInstallEngine(), { wrapper });
    await act(() => result.current.mutateAsync({ engineId: 'kokoro', option: undefined }));
    expect(calls[0]?.body).toBe('{"option":null}');
  });
});
