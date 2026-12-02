// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the built-in assistant independently of local inference.
 * Scope: Default chat, explicitly approved app commands, and proposal provenance across modes.
 * Does NOT belong: Server command parsing, provider detection, or real model inference.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { assistantStream, model, runtimeSetup } from '@/test/assistant';
import { json, mockApi, renderWithApp } from '@/test/render';
import { AssistantLauncher } from './AssistantLauncher';

const BASE = '/api/local-assistant';
const COMMAND = BASE + '/commands';
const manuscript = '/write/' + 'b'.repeat(32);
const examplePrompt = 'Create a new book in the writing desk';
const create = {
  ticket: 'a'.repeat(64),
  title: 'Create a manuscript?',
  tool: 'create_manuscript',
  preview: 'Untitled manuscript',
};

async function commandUi(routes: Record<string, unknown>) {
  const api = mockApi(routes);
  const app = renderWithApp(<AssistantLauncher />, { path: '/*', route: '/library' });
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'TTSNative Assistant' }));
  const panel = within(await screen.findByRole('dialog', { name: 'TTSNative Assistant' }));
  const message = () => panel.getByRole('textbox', { name: 'Ask the assistant' });
  const send = async (prompt: string) => {
    fireEvent.change(message(), { target: { value: prompt } });
    await user.click(panel.getByRole('button', { name: 'Send' }));
  };
  return { ...api, ...app, panel, user, message, send };
}

async function approve(user: ReturnType<typeof userEvent.setup>, title: string) {
  await user.click(await screen.findByRole('button', { name: 'Review action' }));
  const dialog = within(await screen.findByRole('dialog', { name: title }));
  await user.click(dialog.getByRole('button', { name: 'Approve action' }));
}

it('opens directly to usable command chat and creates a manuscript only after approval', async () => {
  const { calls, router, panel, user, message } = await commandUi({
    ['GET ' + BASE + '/settings']: { enabled: false },
    ['POST ' + COMMAND]: { content: 'Review this draft.', proposals: [create] },
    ['POST ' + COMMAND + '/decision']: {
      content: 'Your new manuscript is open.',
      actions: [{ kind: 'navigate', path: manuscript }],
    },
  });
  expect(panel.getByText('What would you like to do?')).toBeVisible();
  expect(message()).toBeVisible();
  expect(panel.queryByRole('link', { name: 'Install Ollama' })).not.toBeInTheDocument();
  await user.click(panel.getByRole('button', { name: 'Open the Library' }));
  expect(message()).toHaveValue('Open the library');
  await user.click(panel.getByRole('button', { name: 'Create a new book' }));
  expect(message()).toHaveValue(examplePrompt);
  expect(calls.some(({ method }) => method === 'POST')).toBe(false);
  await user.click(panel.getByRole('button', { name: 'Send' }));
  expect(await panel.findByText(create.preview)).toBeVisible();
  expect(router.state.location.pathname).toBe('/library');
  expect(calls.some(({ path }) => path.endsWith('/decision'))).toBe(false);
  await approve(user, create.title);
  await waitFor(() => expect(router.state.location.pathname).toBe(manuscript));
  expect(panel.getByText('Your new manuscript is open.')).toBeVisible();
  expect(calls.filter(({ path }) => path.startsWith(BASE)).map(({ path }) => path)).toEqual([
    BASE + '/settings',
    COMMAND,
    COMMAND + '/decision',
  ]);
  const request = JSON.parse(String(calls.find(({ path }) => path === COMMAND)?.body)) as Record<
    string,
    unknown
  >;
  expect(request).toEqual({
    conversationId: expect.stringMatching(/^[0-9a-f]{32}$/u),
    command: examplePrompt,
    context: { screen: 'library' },
  });
});

it('decides proposals through their original authority after switching chat mode', async () => {
  const other = { ...create, ticket: 'c'.repeat(64), title: 'Open the reader?', tool: 'open_book' };
  const { calls, panel, user, send } = await commandUi({
    ['GET ' + BASE + '/settings']: { enabled: true },
    ['GET ' + BASE + '/setup']: runtimeSetup(),
    ['POST ' + COMMAND]: { content: 'App command proposal.', proposals: [create] },
    ['POST ' + COMMAND + '/decision']: { content: 'App command applied.' },
    ['POST ' + BASE + '/chat/stream']: () =>
      assistantStream({ content: 'Model proposal.', proposals: [other] }),
    ['POST ' + BASE + '/tools/decision']: { content: 'Model action applied.' },
  });
  await send(examplePrompt);
  expect(await panel.findByText('App command proposal.')).toBeVisible();
  await user.click(panel.getByRole('button', { name: 'Use a local AI model' }));
  expect(await panel.findByRole('combobox', { name: 'Local model' })).toHaveValue(model);
  await approve(user, create.title);
  expect(await panel.findByText('App command applied.')).toBeVisible();
  expect(panel.queryByRole('button', { name: 'Save reply to Library' })).not.toBeInTheDocument();
  await send('Open my reading copy.');
  expect(await panel.findByText('Model proposal.')).toBeVisible();
  await user.click(panel.getByRole('button', { name: 'Use app commands' }));
  await approve(user, other.title);
  expect(await panel.findByText('Model action applied.')).toBeVisible();
  expect(calls.filter(({ path }) => path.endsWith('/decision')).map(({ path }) => path)).toEqual([
    COMMAND + '/decision',
    BASE + '/tools/decision',
  ]);
});

it('keeps ordinary command chat available after runtime setup fails and rejects overlong commands locally', async () => {
  const { calls, message, panel, user, send } = await commandUi({
    ['GET ' + BASE + '/settings']: { enabled: false },
    ['GET ' + BASE + '/setup']: json(
      { error: { code: 'unavailable', message: 'Runtime is unavailable.' } },
      503,
    ),
    ['POST ' + COMMAND]: { content: 'Search complete.' },
  });
  await send('x'.repeat(601));
  fireEvent.submit(message().closest('form')!);
  expect(panel.getByText('Use 600 characters or fewer.')).toBeVisible();
  expect(calls.some(({ path }) => path === COMMAND)).toBe(false);
  await user.click(panel.getByRole('button', { name: 'Use a local AI model' }));
  expect(await panel.findByText('Runtime is unavailable.')).toBeVisible();
  await user.click(panel.getByRole('button', { name: 'Back to app commands' }));
  expect(message()).toBeVisible();
  await send('Find books about rivers.');
  expect(await panel.findByText('Search complete.')).toBeVisible();
});

it('verifies and selects the explicitly chosen on-device provider for writing only', async () => {
  const name = 'local-writer';
  let running = false;
  let verified = false;
  const { panel, user, send, calls } = await commandUi({
    ['GET ' + BASE + '/settings']: { enabled: false },
    ['PUT ' + BASE + '/settings']: (_: URL, request: RequestInit) =>
      JSON.parse(String(request.body)),
    ['GET ' + BASE + '/setup']: (url: URL) => {
      if (url.searchParams.get('provider') !== 'llama-cpp')
        return runtimeSetup('missing', [], false);
      const state = running ? 'ready' : 'missing';
      return {
        ...runtimeSetup(state, [name], verified),
        runtime: { provider: 'llama-cpp', state, models: [{ name }] },
        verified: verified ? [{ provider: 'llama-cpp', model: name, toolsVerified: false }] : [],
      };
    },
    ['GET ' + BASE + '/setup/model']: { name, chat: true, contextTokens: 8000 },
    ['POST ' + BASE + '/setup/verify']: () => {
      verified = true;
      return {
        model: { name },
        message: 'Writing verified.',
        responseMs: 60,
        toolsVerified: false,
      };
    },
    ['POST ' + BASE + '/chat/stream']: () =>
      assistantStream({ content: 'A locally rewritten line.' }),
  });
  await user.click(panel.getByRole('button', { name: 'Use a local AI model' }));
  await user.click(panel.getByRole('button', { name: 'llama.cpp' }));
  expect(await panel.findByText(/Start an offline llama-server/)).toBeVisible();
  running = true;
  await user.click(panel.getByRole('button', { name: 'Check again' }));
  await user.click(await panel.findByRole('button', { name: 'Test this model' }));
  await user.click(await panel.findByRole('button', { name: 'Model capabilities' }));
  expect(await panel.findByText(/Context window 8[,\s]000 tokens/)).toBeVisible();
  const details = calls.find(({ path }) => path === BASE + '/setup/model');
  expect(details?.query.get('provider')).toBe('llama-cpp');
  await user.click(await panel.findByRole('button', { name: 'Use for writing only' }));
  expect(await panel.findByRole('combobox', { name: 'Local model' })).toHaveValue(name);
  const bodyOf = (suffix: string, method: string) => {
    const request = calls.find((entry) => entry.method === method && entry.path.endsWith(suffix));
    return JSON.parse(String(request?.body)) as unknown;
  };
  expect(bodyOf('/setup/verify', 'POST')).toEqual({
    model: name,
    confirm: true,
    provider: 'llama-cpp',
  });
  expect(bodyOf('/settings', 'PUT')).toMatchObject({
    enabled: true,
    selectedModel: name,
    selectedProvider: 'llama-cpp',
    allowAppActions: false,
  });
  await send('Rewrite this line.');
  expect(await panel.findByText('A locally rewritten line.')).toBeVisible();
  expect(bodyOf('/chat/stream', 'POST')).toMatchObject({
    model: name,
    provider: 'llama-cpp',
    useAppTools: false,
  });
  const setupChecks = calls.filter(({ path }) => path === BASE + '/setup').length;
  await user.click(panel.getByRole('button', { name: 'Close assistant' }));
  await user.click(screen.getByRole('button', { name: 'TTSNative Assistant' }));
  expect(panel.getByText('App commands')).toBeVisible();
  expect(panel.getByText('A locally rewritten line.')).toBeVisible();
  expect(calls.filter(({ path }) => path === BASE + '/setup')).toHaveLength(setupChecks);
});
