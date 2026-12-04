// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Provide shared fixtures for the Settings page tests.
 * Scope: Mock engine, preference and system responses and render the page in a router.
 * Does NOT belong: Assertions or Settings runtime behavior.
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SystemInfo } from '@/api/types';
import type { usePlayer } from '@/features/player/PlayerProvider';
import { json, kokoro, mockApi, PlayerSpy, preferences, renderWithApp, voice } from '@/test/render';
import SettingsPage from '@/features/settings/SettingsPage';

export const system: SystemInfo = {
  version: '2.0.0', python: '3.12.10', platform: 'Windows 11', machine: 'AMD64', cpuCores: 8,
  memoryTotalBytes: 16 * 1024 ** 3, memoryAvailableBytes: 8 * 1024 ** 3, gpus: [],
  onnxProviders: ['CPUExecutionProvider'], networkExposed: true, lanMode: true, telemetry: false, limits: {},
  storage: { dataDir: 'C:/ltts', freeBytes: 50e9, totalBytes: 100e9, modelsBytes: 3e8, audioCacheBytes: 5e7,
    audioCacheLimitBytes: 1e8, voicesBytes: 1e6, exportsBytes: 2e6, databaseBytes: 3e5 },
}; // prettier-ignore

export const failure = () =>
  json({ error: { code: 'down', message: 'The server is restarting.' } }, 503);

export async function confirmRestoreDefaults(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Restore defaults…' }));
  const dialog = screen.getByRole('dialog', { name: 'Restore app and reading defaults?' });
  await user.click(within(dialog).getByRole('button', { name: 'Restore defaults' }));
  return dialog;
}

export function api(overrides: Record<string, unknown> = {}) {
  return mockApi({
    'GET /api/engines': [kokoro()],
    'GET /api/preferences': preferences,
    'GET /api/voices': [
      voice(),
      voice({ id: 'custom:me', name: 'Me', language: 'English', available: false }),
      voice({ id: 'kokoro:bm_george', name: 'George', language: 'English (UK)' }),
    ],
    'GET /api/system': system,
    'GET /api/system/storage': {
      dataDir: 'C:/ltts',
      freeBytes: 50e9,
      cacheLimitBytes: 1024 ** 3,
      recommendedBytes: 2 * 1024 ** 3,
      unreadable: 0,
      categories: [{ category: 'audio', bytes: 512 * 1024 ** 2, count: 42 }],
    },

    'GET /api/pronunciations': [],
    'GET /api/integrations/audiobookshelf': { configured: false, hasKey: false },
    'PUT /api/preferences': (_url: URL, init: RequestInit) => JSON.parse(String(init.body)),
    'POST /api/preferences/reset': preferences,
    ...overrides,
  });
}

export function renderSettings(route = '/settings') {
  const latest: { player: ReturnType<typeof usePlayer> | null } = { player: null };
  const view = renderWithApp(
    <>
      <SettingsPage />
      <PlayerSpy onPlayer={(player) => (latest.player = player)} />
    </>,
    { path: '/settings', route },
  );
  return { user: userEvent.setup(), player: () => latest.player, ...view };
}
