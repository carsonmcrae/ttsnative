// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify opt-in and the user-driven actions of the writing assistant.
 * Scope: Local settings, model selection, one chat and an explicit Library save.
 * Does NOT belong: Live model inference.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import * as lan from '@/features/lan/LanIndicator';
import { documentDetail, json, mockApi, renderWithApp } from '@/test/render';
import { AssistantLauncher } from './AssistantLauncher';
import { AssistantSection } from './AssistantSection';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('opts in, sends an excerpt deliberately, and saves only after the user clicks', async () => {
  vi.spyOn(lan, 'onThisComputer').mockReturnValue(true);
  const { calls } = mockApi({
    'GET /api/local-assistant/settings': { enabled: false },
    'PUT /api/local-assistant/settings': { enabled: true },
    'GET /api/local-assistant/models': { models: ['writer:small', 'writer:medium'] },
    'POST /api/local-assistant/chat': { content: 'A short revision.' },
    'POST /api/documents/text': documentDetail(),
  });
  const user = userEvent.setup();
  renderWithApp(
    <>
      <AssistantSection />
      <AssistantLauncher />
    </>,
  );
  const toggle = await screen.findByRole('switch', { name: 'Enable writing assistant' });
  await waitFor(() => expect(toggle).toBeEnabled());
  expect(screen.queryByRole('button', { name: 'Writing assistant' })).toBeNull();
  await user.click(toggle);
  const open = await screen.findByRole('button', { name: 'Writing assistant' });
  expect(calls.some((call) => call.path.endsWith('/models'))).toBe(false);
  await user.click(open);
  const model = await screen.findByRole('combobox', { name: 'Local model' });
  await user.selectOptions(model, 'writer:medium');
  await user.type(
    screen.getByRole('textbox', { name: 'Ask the assistant' }),
    'Revise this paragraph.',
  );
  await user.click(screen.getByText('Add a manuscript excerpt'));
  await user.type(screen.getByRole('textbox', { name: 'Manuscript excerpt' }), 'The first draft.');
  await user.click(screen.getByRole('button', { name: 'Send' }));
  expect(await screen.findByText('A short revision.')).toBeVisible();
  const chat = calls.find((call) => call.path.endsWith('/chat'));
  expect(JSON.parse(String(chat?.body))).toEqual({
    model: 'writer:medium',
    messages: [{ role: 'user', content: 'Revise this paragraph.' }],
    selectedText: 'The first draft.',
  });
  expect(calls.some((call) => call.path === '/api/documents/text')).toBe(false);
  await user.click(screen.getByRole('button', { name: 'Save reply to Library' }));
  expect(await screen.findByRole('link', { name: 'Open saved draft' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Close writing assistant' }));
  await user.click(screen.getByRole('button', { name: 'Writing assistant' }));
  expect(screen.getByText('A short revision.')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Clear chat' }));
  expect(screen.queryByText('A short revision.')).toBeNull();
});

it('keeps the launcher unavailable on a paired device', () => {
  vi.spyOn(lan, 'onThisComputer').mockReturnValue(false);
  const { calls } = mockApi({});
  renderWithApp(
    <>
      <AssistantSection />
      <AssistantLauncher />
    </>,
  );
  expect(screen.getByText('Manage the assistant on the computer running TTSNative.')).toBeVisible();
  expect(calls.some((call) => call.path.startsWith('/api/local-assistant'))).toBe(false);
});

it('can retry a model connection and shows an empty local model list', async () => {
  vi.spyOn(lan, 'onThisComputer').mockReturnValue(true);
  let connected = false;
  mockApi({
    'GET /api/local-assistant/settings': { enabled: true },
    'GET /api/local-assistant/models': () =>
      connected
        ? { models: [] }
        : json({ error: { code: 'offline', message: 'Start Ollama.' } }, 503),
  });
  const user = userEvent.setup();
  renderWithApp(<AssistantLauncher />);
  await user.click(await screen.findByRole('button', { name: 'Writing assistant' }));
  expect(await screen.findByText('Start Ollama.')).toBeVisible();
  connected = true;
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText(/Install a local model in Ollama/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
});

it('keeps the preference off until settings can be read and saved', async () => {
  vi.spyOn(lan, 'onThisComputer').mockReturnValue(true);
  let settingsAvailable = false;
  let writable = false;
  mockApi({
    'GET /api/local-assistant/settings': () =>
      settingsAvailable
        ? { enabled: false }
        : json({ error: { code: 'offline', message: 'Settings are unavailable.' } }, 503),
    'PUT /api/local-assistant/settings': () =>
      writable
        ? { enabled: true }
        : json({ error: { code: 'busy', message: 'Try saving again.' } }, 503),
  });
  const user = userEvent.setup();
  renderWithApp(<AssistantSection />);
  const toggle = screen.getByRole('switch', { name: 'Enable writing assistant' });
  expect(await screen.findByText('Settings are unavailable.')).toBeVisible();
  expect(toggle).toBeDisabled();
  settingsAvailable = true;
  await user.click(screen.getByRole('button', { name: 'Reload assistant settings' }));
  await waitFor(() => expect(toggle).toBeEnabled());
  await user.click(toggle);
  expect(await screen.findByText('Try saving again.')).toBeVisible();
  expect(toggle).not.toBeChecked();
  writable = true;
  await user.click(toggle);
  await waitFor(() => expect(toggle).toBeChecked());
});
