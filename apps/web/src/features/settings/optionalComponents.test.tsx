// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify handoff from Windows Setup into optional component settings.
 * Scope: Selected items, estimates, compatibility, dismissal, install consent, and source or LAN use.
 * Does NOT belong: Building or running the Windows installer.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { EngineInfo, InstallOption, JobOut } from '@/api/types';
import { json, kokoro, mockApi, preferences, renderWithApp } from '@/test/render';
import { OptionalComponentsSection, OptionalSetupNotice } from './OptionalComponentsSection';

const SETUP = '/api/setup/components';
const DESIGNER_INSTALL = '/api/engines/qwen-designer/install';
const MIB = 1024 ** 2;
const GIB = 1024 ** 3;

const option = (downloadBytes: number, id: string, recommended = false): InstallOption => ({
  id,
  label: id,
  description: 'Local inference',
  downloadBytes,
  diskBytes: downloadBytes * 2,
  recommended,
});

function optional(id: string, name: string, choices: InstallOption[]): EngineInfo {
  return kokoro({
    id,
    name,
    device: null,
    optional: true,
    status: 'not_installed',
    installOptions: choices,
    installedBytes: 0,
  });
}

const engineCatalog = [
  kokoro({
    performance: {
      runtime: 'ONNX Runtime',
      recommendation: 'Automatic',
      accelerator: {
        status: 'available',
        downloadBytes: 2 * GIB,
        diskBytes: 3 * GIB,
        stagingBytes: 5 * GIB,
        blockedReason: null,
      },
    },
  }),
  optional('piper', 'Piper voice pack', [option(24 * MIB, 'all-voices')]),
  optional('qwen-designer', 'Qwen Voice Designer', [
    option(10 * GIB, 'full'),
    option(4 * GIB, 'recommended-model', true),
  ]),
];

const designJob: JobOut = {
  id: 'd'.repeat(32),
  kind: 'install',
  status: 'running',
  progress: 0.1,
  message: 'Downloading Voice Designer',
  payload: {},
  result: null,
  errorCode: null,
  createdAt: '',
  updatedAt: '',
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function renderOptional(routes: Parameters<typeof mockApi>[0] = {}) {
  const { calls } = mockApi({
    'GET /api/preferences': preferences,
    'GET /api/engines': [],
    ...routes,
  });
  renderWithApp(
    <>
      <OptionalSetupNotice />
      <OptionalComponentsSection />
    </>,
  );
  return { calls, user: userEvent.setup() };
}

it('reviews installer selections and waits for the explicit Voice Designer download confirmation', async () => {
  let receiveSelections: (selection: { selected: string[] }) => void = () => undefined;
  const selection = new Promise((resolve) => {
    receiveSelections = resolve;
  });
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const { calls, user } = renderOptional({
    ['GET ' + SETUP]: () => selection,
    'GET /api/engines': engineCatalog,
    ['POST ' + DESIGNER_INSTALL]: designJob,
    ['GET /api/jobs/' + designJob.id]: designJob,
  });
  expect(screen.getByText('Loading choices…')).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Review selected components' })).toBeNull();
  await act(async () =>
    receiveSelections({ selected: ['piper', 'qwen-designer', 'kokoro-cuda', 'local-assistant'] }),
  );
  expect(await screen.findByRole('link', { name: 'Review selected components' })).toHaveAttribute(
    'href',
    '/settings#optional-components',
  );
  expect(
    await screen.findByRole('checkbox', { name: /Piper voices.*24 MB download/ }),
  ).toBeChecked();
  expect(screen.getByRole('checkbox', { name: /Voice Designer.*4.0 GB download/ })).toBeChecked();
  expect(
    screen.getByRole('checkbox', { name: /NVIDIA acceleration.*2.0 GB download/ }),
  ).toBeChecked();
  expect(screen.getByRole('checkbox', { name: /Local writing assistant/ })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: /Voice cloning/ })).not.toBeChecked();
  const review = screen.getByRole('button', { name: 'Review downloads' });
  await user.click(review);
  expect(screen.getByRole('article', { name: 'Piper voice pack' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Add NVIDIA CUDA' })).toBeEnabled();
  expect(screen.getByRole('link', { name: 'Set up the local writing assistant' })).toHaveAttribute(
    'href',
    '/settings?assistant=setup#local-assistant',
  );
  const install = screen.getByRole('button', { name: 'Install Qwen Voice Designer (4.0 GB)' });
  await user.click(install);
  const consent = within(
    await screen.findByRole('dialog', { name: 'Install Qwen Voice Designer?' }),
  );
  expect(calls.every(({ method }) => method === 'GET')).toBe(true);
  await user.click(consent.getByRole('button', { name: 'Cancel' }));
  expect(calls.some(({ method }) => method === 'POST')).toBe(false);
  await user.click(install);
  await user.click(await screen.findByRole('button', { name: 'Start download' }));
  await waitFor(() =>
    expect(calls.filter(({ method }) => method === 'POST')).toMatchObject([
      { path: DESIGNER_INSTALL, body: JSON.stringify({ option: 'recommended-model' }) },
    ]),
  );
});

it('dismisses only the installer handoff and preserves the review when dismissal fails', async () => {
  let attempts = 0;
  const { calls, user } = renderOptional({
    ['GET ' + SETUP]: { selected: ['chatterbox'] },
    ['DELETE ' + SETUP]: () =>
      attempts++ === 0
        ? json({ error: { code: 'busy', message: 'Choices could not be dismissed.' } }, 409)
        : { selected: [] },
  });
  const dismiss = await screen.findByRole('button', { name: 'Dismiss setup choices' });
  await user.click(dismiss);
  expect(await screen.findByRole('alert')).toHaveTextContent('Choices could not be dismissed.');
  expect(screen.getByRole('checkbox', { name: /Voice cloning/ })).toBeChecked();
  expect(screen.getByRole('link', { name: 'Review selected components' })).toBeVisible();
  await user.click(dismiss);
  await waitFor(() =>
    expect(
      screen.queryByRole('link', { name: 'Review selected components' }),
    ).not.toBeInTheDocument(),
  );
  expect(screen.getByRole('button', { name: 'Review downloads' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Dismiss setup choices' })).not.toBeInTheDocument();
  expect(
    calls
      .filter(({ method, path }) => method !== 'GET' && path !== '/api/system/error-references')
      .map(({ method, path }) => [method, path]),
  ).toEqual([
    ['DELETE', SETUP],
    ['DELETE', SETUP],
  ]);
});

it('allows manual review from source and explains unavailable or incompatible components', async () => {
  const blockedReason = 'A compatible NVIDIA GPU is required.';
  const { calls, user } = renderOptional({
    ['GET ' + SETUP]: { selected: [] },
    'GET /api/engines': [
      kokoro(),
      { ...optional('chatterbox', 'Chatterbox Turbo', []), blockedReason },
    ],
  });
  const review = await screen.findByRole('button', { name: 'Review downloads' });
  expect(review).toBeDisabled();
  expect(screen.queryByRole('link', { name: 'Review selected components' })).toBeNull();
  const cloning = screen.getByRole('checkbox', { name: /Voice cloning/ });
  const acceleration = screen.getByRole('checkbox', {
    name: /NVIDIA acceleration.*Hardware check required/,
  });
  await user.click(cloning);
  await user.click(acceleration);
  await user.click(review);
  expect(await screen.findByText(blockedReason)).toBeVisible();
  expect(screen.getByText('This component isn’t available on this computer.')).toBeVisible();
  expect(
    screen.queryByRole('button', { name: /Install Chatterbox Turbo/ }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Add NVIDIA CUDA' })).not.toBeInTheDocument();
  await user.click(cloning);
  expect(screen.queryByText(blockedReason)).not.toBeInTheDocument();
  await user.click(acceleration);
  expect(review).toBeDisabled();
  expect(calls.some(({ method }) => method !== 'GET')).toBe(false);
});

it('keeps installer choices and engine management on the host for paired devices', () => {
  vi.stubGlobal('location', { ...globalThis.location, hostname: '192.168.1.10' });
  const { calls } = renderOptional();
  expect(
    screen.getByText('Manage optional components on the computer running TTSNative.'),
  ).toBeVisible();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('link', { name: 'Review selected components' }),
  ).not.toBeInTheDocument();
  expect(calls.find(({ path }) => path === SETUP || path === '/api/engines')).toBeUndefined();
});

it('keeps manual review usable when the optional setup request is unavailable', async () => {
  const { user } = renderOptional({
    ['GET ' + SETUP]: json(
      { error: { code: 'unavailable', message: 'Setup choices unavailable.' } },
      503,
    ),
  });
  const piper = await screen.findByRole('checkbox', { name: /Piper voices/ });
  expect(piper).not.toBeChecked();
  expect(screen.queryByRole('button', { name: 'Dismiss setup choices' })).not.toBeInTheDocument();
  expect(
    screen.queryByRole('link', { name: 'Review selected components' }),
  ).not.toBeInTheDocument();
  await user.click(piper);
  await user.click(screen.getByRole('button', { name: 'Review downloads' }));
  expect(screen.getByText('This component isn’t available on this computer.')).toBeVisible();
});
