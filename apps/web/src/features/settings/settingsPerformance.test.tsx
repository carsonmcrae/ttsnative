// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Test hardware controls through the Settings page.
 * Scope: Adapter diagnostics, processing preferences, retries, errors, and host access.
 * Does NOT belong: Physical GPU qualification or accelerator download tests.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EnginePerformance } from '@/api/types';
import { kokoro } from '@/test/render';
import { api, failure, renderSettings, system } from '@/test/settings';

afterEach(() => vi.unstubAllGlobals());

const acceleration: EnginePerformance = {
  preference: 'auto',
  runtime: 'PyTorch (CUDA build)',
  initializedDevice: 'cpu',
  lastInferenceDevice: 'cpu',
  notice: 'CUDA stopped. Chatterbox switched to CPU mode.',
  diagnosticCode: 'engine_worker_failed',
  recommendation: 'Automatic tries the installed CUDA runtime.',
};

describe('Performance & hardware acceleration', () => {
  it('shows the detected adapter separately from the engine device and saves choices and retries', async () => {
    let state = { ...acceleration };
    const { calls } = api({
      'GET /api/system': {
        ...system,
        cpuModel: 'Test processor',
        gpus: [{ vendor: 'NVIDIA', name: 'Test GPU', memoryMb: 8192, availableMemoryMb: 4096 }],
      },
      'GET /api/engines': () => [
        kokoro({ id: 'chatterbox', name: 'Chatterbox', performance: state }),
      ],
      'PUT /api/engines/chatterbox/performance': (_url: URL, init: RequestInit) => {
        state = { ...state, ...JSON.parse(String(init.body)), notice: null, diagnosticCode: null };
        return state;
      },
    });
    const { user } = renderSettings('/settings#engines');
    const settings = await screen.findByRole('region', {
      name: 'Performance & hardware acceleration',
    });
    expect(
      await within(settings).findByText('Test GPU · 8.0 GB VRAM · 4.0 GB available'),
    ).toBeInTheDocument();
    expect(within(settings).getByText('Test processor · 8 logical cores')).toBeInTheDocument();
    expect(within(settings).getAllByText('CPU')).toHaveLength(2);
    await user.click(within(settings).getByText('Technical details'));
    expect(within(settings).getByText('engine_worker_failed')).toBeVisible();
    await user.click(within(settings).getByRole('button', { name: 'Retry on next generation' }));
    await waitFor(() => expect(within(settings).queryByText(/CUDA stopped/)).toBeNull());
    const mode = within(settings).getByRole('combobox', { name: 'Chatterbox processing device' });
    await user.selectOptions(mode, 'cpu');
    await waitFor(() => expect(mode).toHaveValue('cpu'));
    expect(calls.filter(({ method }) => method === 'PUT')).toHaveLength(2);
  });

  it('shows a failed save and keeps the current selection', async () => {
    api({
      'GET /api/engines': [
        kokoro({
          performance: {
            ...acceleration,
            notice: null,
            diagnosticCode: null,
            runtime: null,
            initializedDevice: null,
            lastInferenceDevice: null,
          },
        }),
      ],
      'GET /api/system': failure(),
      'PUT /api/engines/kokoro/performance': failure(),
    });
    const { user } = renderSettings('/settings#engines');
    const settings = await screen.findByRole('region', {
      name: 'Performance & hardware acceleration',
    });
    const mode = within(settings).getByRole('combobox', { name: 'Kokoro processing device' });
    await user.selectOptions(mode, 'gpu');
    expect(await within(settings).findAllByText('The server is restarting.')).toHaveLength(2);
    expect(mode).toHaveValue('auto');
  });

  it('shows the pending device and the optional CPU-host runtime alongside engines without choices', async () => {
    let finish!: (value: EnginePerformance) => void;
    const save = new Promise<EnginePerformance>((resolve) => {
      finish = resolve;
    });
    const state: EnginePerformance = {
      ...acceleration,
      accelerator: {
        status: 'blocked',
        blockedReason: 'A compatible NVIDIA GPU is required.',
        downloadBytes: 120,
        diskBytes: 240,
        stagingBytes: 360,
      },
    };
    api({
      'GET /api/engines': [
        kokoro({ performance: state }),
        kokoro({ id: 'piper', name: 'Piper', performance: { ...acceleration, preference: null } }),
        kokoro({ id: 'unconfigured', name: 'Unconfigured' }),
      ],
      'PUT /api/engines/kokoro/performance': () => save,
    });
    const { user } = renderSettings('/settings#engines');
    const panel = await screen.findByRole('region', {
      name: 'Performance & hardware acceleration',
    });
    expect(await within(panel).findByText('None detected')).toBeVisible();
    expect(within(panel).getByRole('button', { name: 'Add NVIDIA CUDA' })).toBeDisabled();
    expect(
      within(panel).queryByRole('combobox', { name: 'Piper processing device' }),
    ).not.toBeInTheDocument();
    const select = within(panel).getByRole('combobox', { name: 'Kokoro processing device' });
    await user.selectOptions(select, 'cpu');
    expect(await within(panel).findByText('Saving processing preference…')).toHaveAttribute(
      'role',
      'status',
    );
    expect(select).toHaveValue('cpu');
    expect(select).toBeDisabled();
    await act(async () => finish({ ...state, preference: 'cpu' }));
    await waitFor(() => expect(select).toBeEnabled());
  });

  it('requires the host computer to change processing preferences', async () => {
    vi.stubGlobal('location', { ...globalThis.location, hostname: '192.168.1.10' });
    api({
      'GET /api/system': {
        ...system,
        gpus: [{ vendor: 'Apple', name: 'Apple Silicon GPU', memoryMb: null }],
      },
      'GET /api/engines': [kokoro({ performance: acceleration })],
    });
    renderSettings('/settings#engines');
    const settings = await screen.findByRole('region', {
      name: 'Performance & hardware acceleration',
    });
    expect(
      within(settings).getByText('Change this on the computer running TTSNative.'),
    ).toBeInTheDocument();
    expect(await within(settings).findByText('Apple Silicon GPU')).toBeInTheDocument();
  });
});
