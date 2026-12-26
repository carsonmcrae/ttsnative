// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Check speech phase feedback and changes to local idle settings.
 * Scope: Delayed status, transient errors and explicit retries.
 * Does NOT belong: Running hardware-dependent synthesis.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { mockApi, json } from '@/test/render';
import { IdleSetting, SpeechWait } from './Startup';

const path = '/api/engines/chatterbox/startup';
const get = 'GET ' + path;
const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('reports real phases while loading and stops polling on cancel', async () => {
  vi.useFakeTimers();
  const { calls } = mockApi({
    [get]: vi
      .fn()
      .mockReturnValueOnce({ phase: 'verifying' })
      .mockReturnValueOnce({ phase: 'loading' })
      .mockReturnValueOnce({ phase: 'ready' })
      .mockReturnValue(json({}, 503)),
  });
  const view = render(
    <QueryClientProvider client={client()}>
      <SpeechWait engineId="chatterbox" />
    </QueryClientProvider>,
  );
  const tick = async (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  await tick(100);
  expect(screen.getByText(/Verifying Chatterbox/)).toBeVisible();
  await tick(2000);
  expect(screen.getByText(/Loading the Chatterbox/)).toBeVisible();
  await tick(2000);
  expect(screen.getByText(/Generating Chatterbox/)).toBeVisible();
  await tick(6000);
  expect(screen.getByText(/Preparing Chatterbox/)).toBeVisible();
  expect(screen.getByText('10s')).toBeVisible();
  expect(screen.getByText(/few minutes/)).toBeVisible();
  view.unmount();
  const count = calls.length;
  await tick(4000);
  expect(calls).toHaveLength(count);
});

it('recovers the preference and retries the chosen idle interval after a busy worker', async () => {
  let finish!: (r: Response) => void;
  const waiting = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const put = vi.fn().mockReturnValueOnce(waiting).mockReturnValue({ idle: '60', phase: 'ready' });
  mockApi({
    [get]: vi
      .fn()
      .mockReturnValueOnce(json({}, 503))
      .mockReturnValue({ idle: 'default', phase: 'idle' }),
    ['PUT ' + path]: put,
  });
  render(
    <QueryClientProvider client={client()}>
      <IdleSetting />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByText('Retry'));
  const select = await screen.findByRole('combobox');
  fireEvent.change(select, { target: { value: '60' } });
  expect(await screen.findByText('Saving idle time…')).toBeVisible();
  expect(select).toBeDisabled();
  expect(select).toHaveValue('60');
  finish(json({ error: { message: 'Engine busy' } }, 409));
  expect(await screen.findByText('Engine busy')).toBeVisible();
  expect(select).toHaveValue('default');
  fireEvent.click(screen.getByText('Retry'));
  await waitFor(() => expect(select).toBeEnabled());
  expect(select).toHaveValue('60');
  expect(put.mock.calls.map((call) => call[1].body)).toEqual(
    Array(2).fill(JSON.stringify({ idle: '60' })),
  );
});
