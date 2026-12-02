// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Test the Kokoro accelerator settings.
 * Scope: Confirmation, installed runtime management, errors and host-only controls.
 * Does NOT belong: Configuring the OS or installing a GPU driver.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { AcceleratorInfo, JobOut } from '@/api/types';
import { json, kokoro, mockApi, preferences, renderWithApp } from '@/test/render';
import { api, renderSettings } from '@/test/settings';
import { AcceleratorPanel } from './AcceleratorPanel';

const path = '/api/engines/kokoro/accelerator';
const pack: AcceleratorInfo = {
  status: 'available',
  downloadBytes: 1_351_072_800,
  diskBytes: 2_003_523_393,
  stagingBytes: 3_354_596_193,
  blockedReason: null,
};
const job: JobOut = {
  id: 'f'.repeat(32),
  kind: 'install',
  status: 'running',
  progress: 0.2,
  message: 'Downloading NVIDIA runtime',
  payload: {},
  result: null,
  errorCode: null,
  createdAt: '',
  updatedAt: '',
};

afterEach(() => vi.unstubAllGlobals());

it('requires consent with the exact download size and exposes a cancellable job', async () => {
  const { calls } = mockApi({
    'GET /api/preferences': preferences,
    [`POST ${path}`]: (_url: URL, init: RequestInit) => {
      expect(JSON.parse(String(init.body))).toEqual({ confirmedBytes: 1_351_072_800 });
      return job;
    },
    'GET /api/jobs/': job,
    'POST /api/jobs/': { ...job, status: 'canceled' },
  });
  const user = userEvent.setup();
  renderWithApp(<AcceleratorPanel accelerator={pack} engineReady />);
  await user.click(screen.getByRole('button', { name: 'Add NVIDIA CUDA' }));
  expect(calls.every((call) => call.method !== 'POST')).toBe(true);
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent('1,351,072,800 bytes');
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(calls.every((call) => call.method !== 'POST')).toBe(true);
  await user.click(screen.getByRole('button', { name: 'Add NVIDIA CUDA' }));
  await user.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Download and install' }),
  );
  expect(await screen.findByRole('progressbar')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() =>
    expect(calls.some((call) => call.path === `/api/jobs/${job.id}/cancel`)).toBe(true),
  );
});

it('reports the failed background install job from an earlier visit', async () => {
  mockApi({
    'GET /api/preferences': preferences,
    ['GET /api/jobs/' + job.id]: {
      ...job,
      status: 'failed',
      message: 'Package verification failed.',
    },
  });
  renderWithApp(<AcceleratorPanel accelerator={{ ...pack, jobId: job.id }} engineReady />);
  expect(await screen.findByText('Package verification failed.')).toBeVisible();
});

it('removes the runtime independently and reports a failed request', async () => {
  const { calls } = mockApi({
    'GET /api/preferences': preferences,
    [`DELETE ${path}`]: json({ error: { code: 'busy', message: 'Try again later.' } }, 409),
  });
  const user = userEvent.setup();
  renderWithApp(<AcceleratorPanel accelerator={{ ...pack, status: 'installed' }} engineReady />);
  await user.click(screen.getByRole('button', { name: 'Remove NVIDIA CUDA' }));
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent('generate new Kokoro speech on the CPU');
  await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
  expect(await screen.findByText('Try again later.')).toBeVisible();
  expect(calls.find((call) => call.method === 'DELETE')?.path).toBe(path);
});

it('refreshes the engine status in Settings after a successful removal', async () => {
  let accelerator: AcceleratorInfo = { ...pack, status: 'installed' };
  const { calls } = api({
    'GET /api/engines': () => [
      kokoro({
        performance: {
          accelerator,
          runtime: 'ONNX Runtime',
          recommendation: 'Use automatic processing.',
        },
      }),
    ],
    [`DELETE ${path}`]: () => {
      accelerator = pack;
      return new Response(null, { status: 204 });
    },
  });
  const { user } = renderSettings('/settings#engines');
  await user.click(await screen.findByRole('button', { name: 'Remove NVIDIA CUDA' }));
  await user.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }),
  );
  expect(await screen.findByRole('button', { name: 'Add NVIDIA CUDA' })).toBeVisible();
  const removal = calls.findIndex((call) => call.path === path && call.method === 'DELETE');
  expect(removal).toBeGreaterThanOrEqual(0);
  expect(calls.slice(removal + 1)).toContainEqual(
    expect.objectContaining({ path: '/api/engines', method: 'GET' }),
  );
});

it('marks missing prerequisites and leaves remote management on the host', async () => {
  mockApi({ 'GET /api/preferences': preferences });
  vi.stubGlobal('location', { ...globalThis.location, hostname: '192.168.1.10' });
  renderWithApp(
    <AcceleratorPanel
      accelerator={{
        ...pack,
        status: 'blocked',
        blockedReason: 'A compatible NVIDIA GPU is required.',
      }}
      engineReady={false}
    />,
  );
  expect(screen.getByText('A compatible NVIDIA GPU is required.')).toBeVisible();
  expect(screen.getByText('Install the Kokoro voice model first.')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Add NVIDIA CUDA' })).toBeNull();
});
