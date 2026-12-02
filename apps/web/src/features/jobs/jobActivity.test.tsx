// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the local activity log.
 * Scope: Loading, refreshing, displayed outcomes, privacy, and keyboard focus.
 * Does NOT belong: Starting a background job or verifying its server-side behavior.
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { JobOut } from '@/api/types';
import { json, mockApi, renderWithApp } from '@/test/render';
import { JobActivityButton } from './JobActivity';

afterEach(() => vi.unstubAllGlobals());

function entry(id: string, overrides: Partial<JobOut>): JobOut {
  return {
    id, kind: 'install', status: 'succeeded', progress: 1, message: 'Done',
    payload: { engineId: 'qwen-designer' }, result: null, errorCode: null,
    createdAt: '2026-12-01T19:05:01Z', updatedAt: '2026-12-01T19:05:02Z', ...overrides,
  }; // prettier-ignore
}

async function openLog() {
  const user = userEvent.setup();
  renderWithApp(<JobActivityButton />);
  const trigger = screen.getByRole('button', { name: 'View activity log' });
  await user.click(trigger);
  const dialog = within(screen.getByRole('dialog', { name: 'Activity log' }));
  return { user, trigger, dialog };
}

it('shows recent installs, successes, failures and other jobs with private fields omitted', async () => {
  mockApi({
    'GET /api/jobs': [
      entry('1', { status: 'failed', errorCode: 'download_failed', message: 'The model host answered HTTP 503.' }),
      entry('2', { payload: { engineId: 'piper', repair: true } }),
      entry('3', { status: 'interrupted', payload: { engineId: 'chatterbox', update: true } }),
      entry('4', { status: 'canceled', payload: { engineId: 'kokoro', accelerator: 'cuda' } }),
      entry('5', { kind: 'export', status: 'paused', message: 'Private manuscript title' }),
      entry('6', { kind: 'voice-design', status: 'running', progress: 0.45, payload: { description: 'Private prompt' } }),
      entry('7', { kind: 'unknown', status: 'queued' }),
      entry('8', { errorCode: 'old_error', payload: { engineId: 'unknown' } }),
    ],
  }); // prettier-ignore
  const { user, trigger, dialog } = await openLog();
  const list = await dialog.findByRole('list', { name: 'Recent activity' });
  for (const text of [
    'Install Qwen Voice Designer', 'Failed', 'download_failed', 'The model host answered HTTP 503.',
    'Repair Piper', 'Completed', 'Update Chatterbox Turbo', 'Interrupted',
    'Install Kokoro NVIDIA acceleration', 'Canceled', 'Audiobook export', 'Paused',
    'Generate Voice Designer auditions', 'In progress', '45%', 'Background job', 'Queued', 'Install speech engine',
  ]) expect(list).toHaveTextContent(text); // prettier-ignore
  expect(list).not.toHaveTextContent(/Private manuscript title|Private prompt|old_error/);
  await user.keyboard('{Escape}');
  expect(trigger).toHaveFocus();
});

it('recovers from a failed request and shows an empty history on refresh', async () => {
  const requests = vi.fn().mockReturnValueOnce(
    json({ error: { code: 'unavailable', message: 'Could not load the list.' } }, 503),
  ).mockReturnValue([]); // prettier-ignore
  const { calls } = mockApi({ 'GET /api/jobs': requests });
  const { user, dialog } = await openLog();
  expect(await dialog.findByRole('alert')).toHaveTextContent('Could not load the list.');
  await user.click(dialog.getByRole('button', { name: 'Refresh' }));
  expect(await dialog.findByText('No background jobs yet.')).toBeVisible();
  expect(calls.filter(({ path }) => path === '/api/jobs')).toHaveLength(2);
});
