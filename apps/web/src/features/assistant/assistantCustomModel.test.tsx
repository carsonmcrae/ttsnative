// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the custom writing connection from assistant setup through chat.
 * Scope: Saving, testing, enabling and removing a provider configuration in the host UI.
 * Does NOT belong: Live model requests or provider protocol handling.
 */
import { fireEvent, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { assistantStream, runtimeSetup } from '@/test/assistant';
import { openAssistantPanel } from '@/test/assistantPanel';
import { json } from '@/test/render';
import { DEFAULT_ASSISTANT } from './queries';

const BASE = '/api/local-assistant';
const CUSTOM = BASE + '/setup/custom';
const endpoint = 'https://models.example/v1';
const model = 'example/writer';
const digest = 'a'.repeat(32);
const empty = { baseUrl: null, model: null, hasKey: false };
const saved = { baseUrl: endpoint, model, hasKey: true };
const unavailable = json(
  { error: { code: 'unavailable', message: 'Connection unavailable.' } },
  503,
);

it('tests a custom endpoint before enabling it for writing and keeps its key out of chat', async () => {
  let config = DEFAULT_ASSISTANT;
  let connection: Record<string, unknown> = empty;
  let verified = false;
  const { calls, user, panel } = await openAssistantPanel({
    ['GET ' + BASE + '/settings']: () => config,
    ['PUT ' + BASE + '/settings']: (_url: URL, request: RequestInit) => {
      config = JSON.parse(String(request.body));
      return config;
    },
    ['GET ' + BASE + '/setup']: (url: URL) => {
      if (url.searchParams.get('provider') !== 'custom') return runtimeSetup('missing', [], false);
      return {
        runtime: { provider: 'custom', state: 'ready', models: [{ name: model }] },
        verified: verified ? [{ provider: 'custom', model, digest, toolsVerified: false }] : [],
      };
    },
    ['GET ' + CUSTOM]: () => connection,
    ['PUT ' + CUSTOM]: () => {
      connection = saved;
      return connection;
    },
    ['POST ' + BASE + '/setup/verify']: () => {
      verified = true;
      return { model: { name: model, digest }, message: 'Model responded.' };
    },
    ['POST ' + BASE + '/chat/stream']: () => assistantStream({ content: 'A model reply.' }),
  });
  await user.click(panel.getByRole('button', { name: 'Use a writing model' }));
  expect(panel.getByRole('button', { name: 'Ollama (recommended)' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await user.click(panel.getByRole('button', { name: 'Custom endpoint' }));
  const base = await panel.findByLabelText('API base URL');
  const modelId = panel.getByLabelText('Model ID');
  const key = panel.getByLabelText('API key');
  fireEvent.change(base, { target: { value: endpoint } });
  fireEvent.change(modelId, { target: { value: model } });
  fireEvent.change(key, { target: { value: 'example-token' } });
  const test = panel.getByRole('button', { name: 'Test connection' });
  await user.click(test);
  await panel.findByText('Model responded.');
  expect(key).toHaveValue('');
  const body = (path: string, method: string) =>
    JSON.parse(String(calls.find((call) => call.path === path && call.method === method)?.body));
  expect(body(CUSTOM, 'PUT')).toEqual({ baseUrl: endpoint, model, apiKey: 'example-token' });
  expect(body(BASE + '/setup/verify', 'POST')).toEqual({
    provider: 'custom',
    model,
    confirm: true,
  });
  expect(config.enabled).toBe(false);
  await user.click(panel.getByRole('button', { name: 'Use model' }));
  expect(await panel.findByRole('combobox', { name: 'Writing model' })).toHaveValue(model);
  expect(panel.getByText(/sends your prompts, recent chat/)).toBeVisible();
  expect(panel.queryByRole('switch', { name: 'Use app tools' })).toBeNull();
  expect(config).toMatchObject({
    enabled: true,
    selectedModel: model,
    selectedProvider: 'custom',
    allowAppActions: false,
  });
  expect(body(BASE + '/settings', 'PUT')).toHaveProperty('customRevision', digest);
  fireEvent.change(panel.getByLabelText('Ask the assistant'), {
    target: { value: 'Draft a line.' },
  });
  await user.click(panel.getByRole('button', { name: 'Send' }));
  expect(await panel.findByText('A model reply.')).toBeVisible();
  const chat = body(BASE + '/chat/stream', 'POST');
  expect(chat).toMatchObject({
    provider: 'custom',
    model,
    customRevision: digest,
    useAppTools: false,
  });
  expect(JSON.stringify(chat)).not.toContain('example-token');
});

it('recovers from connection failures, invalidates a test on edit and disconnects', async () => {
  let reads = 0;
  let tests = 0;
  let removals = 0;
  const { calls, user, panel } = await openAssistantPanel({
    ['GET ' + BASE + '/settings']: { ...DEFAULT_ASSISTANT, selectedProvider: 'custom' },
    ['GET ' + BASE + '/setup']: { runtime: { provider: 'custom', state: 'missing' }, verified: [] },
    ['GET ' + CUSTOM]: () => (++reads === 1 ? unavailable.clone() : saved),
    ['PUT ' + CUSTOM]: saved,
    ['POST ' + BASE + '/setup/verify']: () =>
      ++tests === 1 ? unavailable.clone() : { model: { name: model, digest }, message: 'Ready.' },
    ['DELETE ' + CUSTOM]: () =>
      ++removals === 1 ? unavailable.clone() : new Response(null, { status: 204 }),
  });
  await user.click(panel.getByRole('button', { name: 'Use a writing model' }));
  expect(await panel.findByRole('alert')).toHaveTextContent('Connection unavailable.');
  await user.click(panel.getByRole('button', { name: 'Retry connection settings' }));
  expect(await panel.findByLabelText('API base URL')).toHaveValue(endpoint);
  expect(panel.getByLabelText('API key')).toHaveValue('');
  const test = panel.getByRole('button', { name: 'Test connection' });
  await user.click(test);
  expect(await panel.findByRole('alert')).toHaveTextContent('Connection unavailable.');
  expect(panel.queryByRole('button', { name: 'Use model' })).toBeNull();
  await user.click(test);
  await panel.findByRole('button', { name: 'Use model' });
  await user.type(panel.getByLabelText('Model ID'), '-changed');
  expect(panel.queryByRole('button', { name: 'Use model' })).toBeNull();
  const disconnect = panel.getByRole('button', { name: 'Disconnect' });
  await user.click(disconnect);
  expect(await panel.findByRole('alert')).toHaveTextContent('Connection unavailable.');
  await user.click(disconnect);
  await waitFor(() => expect(panel.getByLabelText('API base URL')).toHaveValue(''));
  expect(panel.getByLabelText('Model ID')).toHaveValue('');
  expect(panel.queryByRole('button', { name: 'Disconnect' })).toBeNull();
  expect(calls.find(({ path, method }) => path === CUSTOM && method === 'PUT')?.body).toBe(
    JSON.stringify({ baseUrl: endpoint, model }),
  );
});
