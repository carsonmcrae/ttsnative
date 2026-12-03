// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify that each selected Settings reset changes only its chosen preferences.
 * Scope: Reset previews, individual scopes, and links to guarded connection controls.
 * Does NOT belong: Tests for the server's persistence or entirely separate destructive moves.
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { readReadingText } from '@/lib/readingText';
import { mockApi, preferences, renderWithApp } from '@/test/render';
import SettingsPage from './SettingsPage';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.removeItem('ltts.readingText');
});

function api() {
  return mockApi({
    'GET /api/preferences': preferences,
    'PUT /api/preferences': preferences,
    'POST /api/preferences/reset': preferences,
    'GET /api/integrations/audiobookshelf': { configured: false, hasKey: false },
  });
}

function renderSettings() {
  const { router } = renderWithApp(<SettingsPage />, { path: '/settings', route: '/settings' });
  return { router, user: userEvent.setup() };
}

it.each([
  ['appearance', 'Appearance defaults restored.', false],
  ['reading', 'Reading defaults restored.', true],
  ['voice', 'Default voice restored.', false],
])('previews and applies only the selected %s reset', async (scope, message, resetText) => {
  const { calls } = api();
  const { user } = renderSettings();
  await user.click(screen.getByRole('radio', { name: 'Neutral Dark' }));
  await user.click(screen.getByText('Reading appearance'));
  await user.click(screen.getByRole('radio', { name: 'Large' }));
  await user.click(screen.getByRole('button', { name: 'Restore defaults…' }));
  const dialog = screen.getByRole('dialog', { name: 'Restore app and reading defaults?' });
  await user.selectOptions(within(dialog).getByLabelText('Preferences to restore'), scope);
  await user.click(within(dialog).getByRole('button', { name: 'Restore defaults' }));
  expect(await screen.findByText(message)).toBeVisible();
  expect(
    screen.getByRole('radio', { name: scope === 'appearance' ? 'System' : 'Neutral Dark' }),
  ).toBeChecked();
  expect(readReadingText().size).toBe(resetText ? 'medium' : 'large');
  const mutations = calls
    .filter(({ method }) => method === 'POST')
    .map(({ path, body }) => [path, body]);
  expect(mutations).toEqual(
    scope === 'appearance' ? [] : [['/api/preferences/reset', JSON.stringify({ scope })]],
  );
});

it('keeps pending error references when restoring all preferences', async () => {
  api();
  const { user } = renderSettings();
  const id = 'TTS-0123456789abcdef';
  const key = 'ltts.pendingErrorReference.v2.' + id;
  const pending = JSON.stringify({ report: { id, source: 'runtime', code: 'unexpected' }, at: 1 });
  localStorage.setItem(key, pending);

  await user.click(screen.getByRole('button', { name: 'Restore defaults…' }));
  const dialog = screen.getByRole('dialog', { name: 'Restore app and reading defaults?' });
  await user.click(within(dialog).getByRole('button', { name: 'Restore defaults' }));

  expect(await screen.findByText('Appearance and playback defaults restored.')).toBeVisible();
  expect(localStorage.getItem(key)).toBe(pending);
});

it('opens the separate auditable connections controls from reset', async () => {
  api();
  const { user, router } = renderSettings();
  await user.click(screen.getByRole('button', { name: 'Restore defaults…' }));
  await user.click(screen.getByText('Manage custom rules or connections'));
  await user.click(
    within(screen.getByRole('dialog')).getByRole('link', { name: 'Audiobookshelf' }),
  );
  expect(router.state.location.hash).toBe('#audiobookshelf');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
