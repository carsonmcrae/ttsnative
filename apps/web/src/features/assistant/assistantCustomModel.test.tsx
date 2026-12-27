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
const empty = { baseUrl: null, model: null, hasKey: false, revision: null };
const saved = { baseUrl: endpoint, model, hasKey: true, revision: digest };
const prior = { role: 'user', content: 'LOCAL-ONLY-HISTORY' };
const unavailable = json(
  { error: { code: 'unavailable', message: 'Connection unavailable.' } },
  503,
);

it('tests a custom endpoint before enabling it for writing and keeps its key out of chat', async () => {
  let config = { ...DEFAULT_ASSISTANT, rememberChat: true };
  let connection: Record<string, unknown> = empty;
  let verified = false;
  const { calls, user, panel } = await openAssistantPanel({
    ['GET ' + BASE + '/settings']: () => config,
    ['GET ' + BASE + '/conversation']: { id: 'b'.repeat(32), turns: [prior] },
    ['PUT ' + BASE + '/conversation']: (_url: URL, request: RequestInit) =>
      JSON.parse(String(request.body)),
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
  modelId.removeAttribute('name');
  await user.click(test);
  await panel.findByText('Enter an API base URL and model ID.');
  expect(calls.some((call) => call.path === CUSTOM && call.method === 'PUT')).toBe(false);
  expect(key).toHaveValue('');
  modelId.setAttribute('name', 'model');
  fireEvent.change(key, { target: { value: 'example-token' } });
  await user.click(test);
  await panel.findByText('Model responded.');
  expect(key).toHaveValue('');
  const body = (path: string, method: string) =>
    JSON.parse(String(calls.find((call) => call.path === path && call.method === method)?.body));
  expect(body(CUSTOM, 'PUT')).toEqual({
    baseUrl: endpoint,
    model,
    apiKey: 'example-token',
    customRevision: null,
  });
  expect(body(BASE + '/setup/verify', 'POST')).toEqual({
    provider: 'custom',
    model,
    confirm: true,
    customRevision: digest,
  });
  expect(config.enabled).toBe(false);
  await user.click(panel.getByRole('button', { name: 'Use model' }));
  expect(await panel.findByRole('combobox', { name: 'Writing model' })).toHaveValue(model);
  expect(await panel.findByText(endpoint)).toBeVisible();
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
  const send = panel.getByRole('button', { name: 'Send' });
  expect(send).toBeDisabled();
  fireEvent.submit(send.closest('form')!);
  expect(calls.some(({ path }) => path === BASE + '/chat/stream')).toBe(false);
  await user.click(panel.getByRole('checkbox', { name: 'Send writing prompts to this endpoint' }));
  const history = panel.getByRole('checkbox', {
    name: 'Include recent chat, including earlier local turns',
  });
  expect(history).not.toBeChecked();
  await user.click(panel.getByText('Add manuscript excerpt'));
  fireEvent.change(panel.getByLabelText('Manuscript excerpt'), {
    target: { value: 'SHARED-EXCERPT' },
  });
  expect(panel.getByText('Manuscript excerpt included')).toBeVisible();
  await user.click(send);
  expect(await panel.findByText('A model reply.')).toBeVisible();
  const chat = body(BASE + '/chat/stream', 'POST');
  expect(chat).toEqual({
    provider: 'custom',
    model,
    customRevision: digest,
    confirmCustomData: true,
    useAppTools: false,
    context: null,
    conversationId: 'b'.repeat(32),
    selectedText: 'SHARED-EXCERPT',
    messages: [{ role: 'user', content: 'Draft a line.' }],
  });
  expect(JSON.stringify(chat)).not.toContain('example-token');
  await user.click(history);
  fireEvent.change(panel.getByLabelText('Ask the assistant'), {
    target: { value: 'Revise the opening.' },
  });
  await user.click(send);
  await waitFor(() => {
    const sent = calls.filter(({ path }) => path === BASE + '/chat/stream');
    expect(sent).toHaveLength(2);
    expect(JSON.parse(String(sent[1]?.body)).messages).toContainEqual(prior);
  });
  const commands = panel.getByRole('button', { name: 'Use app commands' });
  await waitFor(() => expect(commands).toBeEnabled());
  await user.click(commands);
  await user.click(panel.getByRole('button', { name: 'Use a writing model' }));
  expect(
    await panel.findByRole('checkbox', { name: 'Send writing prompts to this endpoint' }),
  ).not.toBeChecked();
  expect(panel.getByText('Add manuscript excerpt')).toBeVisible();
});

it('recovers from connection failures, invalidates a test on edit and disconnects', async () => {
  let reads = 0;
  let tests = 0;
  let removals = 0;
  let keyClears = 0;
  const { calls, user, panel } = await openAssistantPanel({
    ['GET ' + BASE + '/settings']: { ...DEFAULT_ASSISTANT, selectedProvider: 'custom' },
    ['GET ' + BASE + '/setup']: { runtime: { provider: 'custom', state: 'missing' }, verified: [] },
    ['GET ' + CUSTOM]: () => (++reads === 1 ? unavailable.clone() : saved),
    ['PUT ' + CUSTOM]: (_url: URL, request: RequestInit) => {
      if (JSON.parse(String(request.body)).apiKey !== '') return saved;
      return ++keyClears === 1 ? unavailable.clone() : { ...saved, hasKey: false };
    },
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
  const clear = panel.getByRole('button', { name: 'Clear saved key' });
  await user.click(clear);
  expect(await panel.findByRole('alert')).toHaveTextContent('Connection unavailable.');
  expect(clear).toBeEnabled();
  await user.click(clear);
  expect(await panel.findByText('API key cleared. Test the connection again.')).toBeVisible();
  const updates = calls.filter(({ path, method }) => path === CUSTOM && method === 'PUT');
  expect(JSON.parse(String(updates.at(-1)?.body))).toEqual({
    baseUrl: endpoint,
    model,
    apiKey: '',
    customRevision: digest,
  });
  expect(tests).toBe(2);
  const disconnect = panel.getByRole('button', { name: 'Disconnect' });
  await user.click(disconnect);
  expect(await panel.findByRole('alert')).toHaveTextContent('Connection unavailable.');
  await user.click(disconnect);
  await waitFor(() => expect(panel.getByLabelText('API base URL')).toHaveValue(''));
  expect(panel.getByLabelText('Model ID')).toHaveValue('');
  expect(panel.queryByRole('button', { name: 'Disconnect' })).toBeNull();
  expect(calls.find(({ path, method }) => path === CUSTOM && method === 'PUT')?.body).toBe(
    JSON.stringify({ baseUrl: endpoint, model, customRevision: digest }),
  );
});

it.each([digest, null])(
  'blocks writing when the destination does not match verification revision %s',
  async (verifiedDigest) => {
    let reads = 0;
    let configured = { ...saved, revision: 'c'.repeat(32) };
    const { calls, user, panel } = await openAssistantPanel({
      ['GET ' + BASE + '/settings']: {
        ...DEFAULT_ASSISTANT,
        enabled: true,
        selectedProvider: 'custom',
        selectedModel: model,
      },
      ['GET ' + BASE + '/setup']: {
        runtime: { provider: 'custom', state: 'ready', models: [{ name: model, digest }] },
        verified: [{ provider: 'custom', model, digest: verifiedDigest, toolsVerified: false }],
      },
      ['GET ' + CUSTOM]: () => {
        reads++;
        return configured;
      },
    });
    await user.click(panel.getByRole('button', { name: 'Use a writing model' }));
    expect(await panel.findByText(/verified writing destination is unavailable/)).toBeVisible();
    expect(panel.queryByText(endpoint)).toBeNull();
    expect(
      panel.queryByRole('checkbox', { name: 'Send writing prompts to this endpoint' }),
    ).toBeNull();
    fireEvent.change(panel.getByLabelText('Ask the assistant'), {
      target: { value: 'STILL-LOCAL' },
    });
    expect(panel.getByRole('button', { name: 'Send' })).toBeDisabled();
    expect(calls.some(({ path }) => path === BASE + '/chat/stream')).toBe(false);
    const previousReads = reads;
    configured = saved;
    await user.click(panel.getByRole('button', { name: 'Check destination again' }));
    await waitFor(() => expect(reads).toBeGreaterThan(previousReads));
    if (verifiedDigest) expect(await panel.findByText(endpoint)).toBeVisible();
  },
);
