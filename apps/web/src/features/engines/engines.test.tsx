// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Tests for installing, monitoring and removing speech engines.
 * Scope: Status badges for every engine state, live progress with cancel, install options without a
 *   recommendation, failed installs and failed requests, a PC that can never install an engine,
 *   removal with confirmation, and the default voices banner shown when Kokoro is missing; repairing
 *   damaged model files.
 * Does NOT belong: The install/update happy paths (src/test/flows.test.tsx).
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EngineInfo, JobOut } from '@/api/types';
import { json, kokoro, mockApi, preferences, renderWithApp } from '@/test/render';
import { renderSettings } from '@/test/settings';
import { DefaultVoicesBanner, EnginePanel } from './EngineSetup';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const job = (overrides: Partial<JobOut>): JobOut => ({
  id: 'j'.repeat(32), kind: 'install', status: 'running', progress: 0.2, message: 'Downloading…',
  payload: {}, result: null, errorCode: null, createdAt: '', updatedAt: '', ...overrides,
}); // prettier-ignore

const engine = (overrides: Partial<EngineInfo>) =>
  kokoro({ id: 'chatterbox', name: 'Chatterbox Turbo', device: null, ...overrides });

const base = { 'GET /api/preferences': preferences, 'GET /api/engines': [kokoro()] };

describe('EnginePanel', () => {
  it.each([
    ['piper', 'Piper voice pack'],
    ['chatterbox', 'Chatterbox Turbo'],
  ])(
    'focuses the installation panel for %s when opened from the voice library',
    async (id, name) => {
      const { calls } = mockApi({
        ...base,
        'GET /api/engines': [
          kokoro(),
          engine({ id: 'piper', name: 'Piper voice pack', status: 'not_installed' }),
          engine({ status: 'not_installed' }),
        ],
      });
      const { user } = renderSettings('/settings?engine=' + id + '#engines');
      const panel = await screen.findByRole('article', { name });
      await waitFor(() => expect(panel).toHaveFocus());
      expect(
        within(panel).getByRole('button', { name: new RegExp('Install ' + name) }),
      ).toBeVisible();
      expect(calls.every(({ method }) => method === 'GET')).toBe(true);
      await user.click(screen.getByRole('link', { name: 'Appearance' }));
      expect(panel).not.toBeVisible();
      expect(panel).not.toHaveFocus();
    },
  );

  it('labels every engine state', async () => {
    mockApi({
      ...base,
      'GET /api/jobs/u': job({ id: 'u', payload: { update: true }, message: 'Updating runtime' }),
      'GET /api/jobs/i': job({ id: 'i' }),
    });
    renderWithApp(
      <>
        <EnginePanel engine={engine({ status: 'installing', installJobId: 'u' })} />
        <EnginePanel engine={kokoro({ status: 'installing', installJobId: 'i' })} />
        <EnginePanel engine={engine({ id: 'broken', name: 'Broken', status: 'error' })} />
        <EnginePanel engine={engine({ id: 'extra', name: 'Extra', status: 'not_installed', optional: true })} />
        <EnginePanel engine={engine({ id: 'base', name: 'Base', status: 'not_installed' })} />
      </>,
    ); // prettier-ignore
    expect(await screen.findByText('Updating')).toBeInTheDocument();
    expect(
      await screen.findByRole('progressbar', { name: 'Installing Kokoro' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Installing')).toBeInTheDocument();
    expect(screen.getByText('Needs attention')).toBeInTheDocument();
    expect(screen.getByText('Optional')).toBeInTheDocument();
    expect(screen.getByText('Not installed')).toBeInTheDocument();
    const updating = screen.getByRole('article', { name: 'Chatterbox Turbo' });
    expect(within(updating).getByText('Using 337 MB')).toBeInTheDocument();
  });

  it('cancels a running install', async () => {
    const { calls } = mockApi({
      ...base,
      'GET /api/jobs/': job({}),
      'POST /api/jobs/': job({ status: 'canceled', message: 'Canceled.' }),
    });
    const user = userEvent.setup();
    renderWithApp(<EnginePanel engine={engine({ status: 'installing', installJobId: 'j' })} />);
    expect(
      await screen.findByRole('progressbar', { name: 'Installing Chatterbox Turbo' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() =>
      expect(calls.some((call) => call.path === `/api/jobs/${'j'.repeat(32)}/cancel`)).toBe(true),
    );
  });

  it('explains a failed installation and keeps the install button', async () => {
    const accepted = vi.spyOn(console, 'log').mockImplementation(() => {});
    const rejected = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockApi({
      ...base,
      'POST /api/engines/': job({}),
      'GET /api/jobs/': job({ status: 'failed', message: 'The download was interrupted.' }),
    });
    const user = userEvent.setup();
    renderWithApp(
      <EnginePanel engine={engine({ status: 'not_installed', installOptions: [], installedBytes: 0 })} />,
    ); // prettier-ignore
    expect(screen.getByText('Needs about 0 B of disk space')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Install Chatterbox Turbo (0 B)' }));
    const failed = await screen.findByText('Installation failed');
    expect(failed.closest('[role="alert"]')).toHaveTextContent('The download was interrupted.');
    expect(await screen.findByText('Chatterbox Turbo install failed')).toBeInTheDocument();
    expect(accepted).toHaveBeenCalledWith('[TTSNative] Engine install accepted', {
      engineId: 'chatterbox', jobId: 'j'.repeat(32),
    }); // prettier-ignore
    expect(rejected).toHaveBeenCalledWith('[TTSNative] Engine job failed', {
      jobId: 'j'.repeat(32), operation: 'install', status: 'failed', code: null,
    }); // prettier-ignore
  });

  it('shows why an install could not start and defaults to the first option', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { calls } = mockApi({
      ...base,
      'POST /api/engines/': json({ error: { code: 'offline', message: 'No connection.' } }, 503),
    });
    const user = userEvent.setup();
    const options = [
      { id: 'gpu', label: 'GPU', description: '', downloadBytes: 2e9, diskBytes: 3e9, recommended: false },
      { id: 'cpu', label: 'CPU', description: '', downloadBytes: 1e9, diskBytes: 2e9, recommended: false },
    ]; // prettier-ignore
    renderWithApp(
      <EnginePanel engine={engine({ status: 'not_installed', installOptions: options })} />,
    );
    expect(screen.getByRole('radio', { name: /GPU/ })).toBeChecked();
    await user.click(screen.getByRole('button', { name: /Install Chatterbox Turbo/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection.');
    expect(calls.find((call) => call.method === 'POST')?.body).toBe('{"option":"gpu"}');
    expect(warning).toHaveBeenCalledWith('[TTSNative] Engine request failed', {
      engineId: 'chatterbox', operation: 'install', code: 'offline',
    }); // prettier-ignore
  });

  it('keeps each engine setup panel independently labelled and selectable', async () => {
    mockApi(base);
    const user = userEvent.setup();
    const selectedEngine = engine({
      status: 'not_installed',
      installOptions: [
        {
          id: 'cpu',
          label: 'CPU',
          description: '',
          downloadBytes: 1,
          diskBytes: 2,
          recommended: true,
        },
        {
          id: 'gpu',
          label: 'GPU',
          description: '',
          downloadBytes: 1,
          diskBytes: 2,
          recommended: false,
        },
      ],
    });
    renderWithApp(
      <>
        <EnginePanel engine={selectedEngine} />
        <EnginePanel engine={selectedEngine} />
      </>,
    );
    const [one, two] = screen.getAllByRole('article', { name: selectedEngine.name });
    expect(one!.getAttribute('aria-labelledby')).not.toBe(two!.getAttribute('aria-labelledby'));
    const gpu = within(two!).getByRole('radio', { name: /GPU/ });
    await user.click(gpu);
    expect(gpu).toBeChecked();
    expect(within(one!).getByRole('radio', { name: /CPU/ })).toBeChecked();
  });

  it('says why a PC can never install an engine instead of offering it', () => {
    mockApi(base);
    const blockedReason = 'Windows on this PC is in S mode, which only runs software from the Microsoft Store.'; // prettier-ignore
    renderWithApp(
      <>
        <EnginePanel engine={engine({ status: 'not_installed', blockedReason })} />
        <EnginePanel engine={engine({ id: 'ready', name: 'Ready', blockedReason })} />
      </>,
    );
    const blocked = screen.getByRole('article', { name: 'Chatterbox Turbo' });
    expect(within(blocked).getByText('Can’t be installed on this PC')).toBeInTheDocument();
    expect(within(blocked).getByText(blockedReason)).toBeInTheDocument();
    expect(within(blocked).queryByRole('button', { name: /Install/ })).not.toBeInTheDocument();
    // An engine that is already installed says nothing of it.
    const ready = screen.getByRole('article', { name: 'Ready' });
    expect(within(ready).queryByText('Can’t be installed on this PC')).not.toBeInTheDocument();
  });

  it('removes an installed engine after confirmation', async () => {
    const { calls } = mockApi({
      ...base,
      'DELETE /api/engines/': new Response(null, { status: 204 }),
    });
    const user = userEvent.setup();
    renderWithApp(<EnginePanel engine={engine({ device: 'cuda' })} />);
    expect(screen.getByText('Using 337 MB · running on CUDA')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    const confirm = await screen.findByRole('dialog', { name: 'Remove Chatterbox Turbo?' });
    await user.click(within(confirm).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(calls.find((call) => call.method === 'DELETE')?.path).toBe('/api/engines/chatterbox');
  });
});

describe('Repairing damaged model files', () => {
  it('logs a maintenance request failure without its unexpected response details', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockApi({ ...base, 'POST /api/engines/kokoro/repair': new Response('Invalid JSON') });
    const user = userEvent.setup();
    renderWithApp(<EnginePanel engine={kokoro({ status: 'needs_repair' })} />);
    await user.click(screen.getByRole('button', { name: 'Repair Kokoro' }));
    await waitFor(() => expect(warning).toHaveBeenCalledWith('[TTSNative] Engine request failed', {
      engineId: 'kokoro', operation: 'repair', code: 'unexpected',
    })); // prettier-ignore
  });

  it('says what is wrong, keeps the engine removable and repairs it', async () => {
    let polls = 0;
    const repairJob = (overrides: Partial<JobOut>) =>
      job({ payload: { engineId: 'kokoro', repair: true }, ...overrides });
    const { calls } = mockApi({
      ...base,
      'POST /api/engines/': repairJob({ message: 'Downloading kokoro-v1.0.onnx' }),
      'GET /api/jobs/': () =>
        ++polls < 2
          ? repairJob({ message: 'Downloading kokoro-v1.0.onnx' })
          : repairJob({ status: 'succeeded', progress: 1 }),
    });
    const user = userEvent.setup();
    const damaged = kokoro({
      status: 'needs_repair',
      statusMessage: 'The Kokoro model needs repair: kokoro-v1.0.onnx is missing.',
      damagedFiles: ['kokoro-v1.0.onnx'],
    });
    renderWithApp(<EnginePanel engine={damaged} />);
    expect(screen.getByText('Needs repair')).toBeInTheDocument();
    expect(screen.getByText('Model files need repair').parentElement).toHaveTextContent(
      "kokoro-v1.0.onnx is missing. Your documents, recordings, voices and other models aren't touched.",
    );
    expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Install/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Repair Kokoro' }));
    expect(
      await screen.findByRole('progressbar', { name: 'Repairing Kokoro' }),
    ).toBeInTheDocument();
    expect(
      calls.filter(({ method, path }) => method === 'POST' && path.startsWith('/api/engines')),
    ).toMatchObject([{ path: '/api/engines/kokoro/repair' }]);
    expect(
      await screen.findByText('Kokoro is repaired', {}, { timeout: 4000 }),
    ).toBeInTheDocument();
  });

  it('asks for a repair, not an install, when the default voice model is damaged', async () => {
    mockApi({ ...base, 'GET /api/engines': [kokoro({ status: 'needs_repair' })] });
    renderWithApp(<DefaultVoicesBanner />);
    expect(await screen.findByText('Repair the voice model to keep listening')).toBeInTheDocument();
  });
});

describe('DefaultVoicesBanner', () => {
  it('asks for the voice model only when Kokoro is known and not ready', async () => {
    mockApi({ ...base, 'GET /api/engines': [kokoro({ status: 'not_installed' })] });
    renderWithApp(<DefaultVoicesBanner />);
    expect(
      await screen.findByText('Install the voice model to start listening'),
    ).toBeInTheDocument();
  });

  it('stays hidden when the server lists no Kokoro engine', async () => {
    const { fetchMock } = mockApi({ ...base, 'GET /api/engines': [] });
    const { container } = renderWithApp(<DefaultVoicesBanner />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(container).not.toHaveTextContent('Install the voice model');
  });
});
