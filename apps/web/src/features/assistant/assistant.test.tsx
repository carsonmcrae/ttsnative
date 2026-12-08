// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the assistant's host setup and explicit user actions.
 * Scope: Mocked runtime discovery, safe download and activation, context and action confirmations.
 * Does NOT belong: Live model inference.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import * as lan from '@/features/lan/LanIndicator';
import { anotherModel, assistantStream, model, runtimeSetup } from '@/test/assistant';
import { documentDetail, json, mockApi, renderWithApp } from '@/test/render';
import { AssistantLauncher } from './AssistantLauncher';
import { AssistantSection } from './AssistantSection';

const BASE = '/api/local-assistant';
const path = (name: string) => BASE + name;
async function open(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'TTSNative Assistant' }));
  const choose = screen.queryByRole('button', { name: 'Use a writing model' });
  if (choose) await user.click(choose);
}
const verifiedTools = {
  ['GET ' + path('/settings')]: { enabled: true, allowAppActions: true },
  ['GET ' + path('/setup')]: runtimeSetup('ready', [model], true, true),
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('keeps the launcher visible, detects an existing model and opts in only on request', async () => {
  let verified = false;
  const { calls } = mockApi({
    ['GET ' + path('/settings')]: { enabled: false },
    ['GET ' + path('/setup')]: () => runtimeSetup('ready', [model], verified),
    ['POST ' + path('/setup/verify')]: () => {
      verified = true;
      return {
        model: { name: model },
        toolsVerified: false,
        responseMs: 400,
        message: 'Local writing verified.',
      };
    },
    ['PUT ' + path('/settings')]: (_: URL, init: RequestInit) => JSON.parse(String(init.body)),
  });
  const user = userEvent.setup();
  renderWithApp(<AssistantLauncher />);
  expect(calls.some(({ path: entry }) => entry.endsWith('/setup'))).toBe(false);
  await open(user);
  await user.click(await screen.findByRole('button', { name: 'Test this model' }));
  expect(await screen.findByText(/Local writing verified/)).toBeVisible();
  expect(calls.some(({ method }) => method === 'PUT')).toBe(false);
  await user.click(await screen.findByRole('button', { name: 'Use for writing only' }));
  expect(await screen.findByLabelText('Ask the assistant')).toBeVisible();
});

it('guides a clean machine to the official installer and requires download and privacy confirmation', async () => {
  let state = 'missing';
  const { calls } = mockApi({
    ['GET ' + path('/settings')]: { enabled: false },
    ['GET ' + path('/setup')]: () => runtimeSetup(state, [], false),
    ['POST ' + path('/setup/privacy')]: () => {
      state = 'ready';
      return new Response(null, { status: 204 });
    },
    ['POST ' + path('/setup/download')]: json(
      { error: { code: 'offline', message: 'Retry after connecting.' } },
      503,
    ),
  });
  const user = userEvent.setup();
  renderWithApp(<AssistantLauncher />);
  await open(user);
  expect(await screen.findByRole('link', { name: 'Install Ollama' })).toHaveAttribute(
    'href',
    'https://ollama.com/download/OllamaSetup.exe',
  );
  state = 'cloud_enabled';
  await user.click(screen.getByRole('button', { name: 'Check again' }));
  await user.click(await screen.findByRole('button', { name: 'Use Ollama locally only' }));
  const privacy = screen.getByRole('dialog', { name: 'Turn off Ollama cloud features?' });
  expect(calls.some(({ method }) => method === 'POST')).toBe(false);
  await user.click(within(privacy).getByRole('button', { name: 'Turn off cloud features' }));
  await user.click(await screen.findByRole('button', { name: 'Review download' }));
  const download = screen.getByRole('dialog', { name: 'Download Qwen3 1.7B?' });
  expect(calls.some(({ path: entry }) => entry.endsWith('/download'))).toBe(false);
  await user.click(within(download).getByRole('button', { name: 'Start download' }));
  expect(await screen.findByText('Retry after connecting.')).toBeVisible();
});

it('sends selected text deliberately, keeps history when switching models, and saves only on request', async () => {
  const { calls } = mockApi({
    ['GET ' + path('/settings')]: { enabled: true },
    ['PUT ' + path('/settings')]: (_: URL, init: RequestInit) => JSON.parse(String(init.body)),
    ['GET ' + path('/setup')]: runtimeSetup('ready', [model, anotherModel]),
    ['POST ' + path('/chat/stream')]: () =>
      assistantStream({ content: 'A short revision.' }, [{ type: 'token', text: 'A short' }]),
    'POST /api/documents/text': documentDetail(),
    ['PUT ' + path('/conversation')]: { turns: [] },
  });
  const user = userEvent.setup();
  renderWithApp(<AssistantLauncher />);
  await open(user);
  await user.selectOptions(
    await screen.findByRole('combobox', { name: 'Writing model' }),
    anotherModel,
  );
  await user.type(screen.getByLabelText('Ask the assistant'), 'Revise this paragraph.');
  await user.click(screen.getByText('Share context'));
  await user.click(screen.getByRole('switch', { name: 'Include current screen' }));
  await user.type(screen.getByLabelText('Manuscript excerpt'), 'The first draft.');
  await user.click(screen.getByRole('button', { name: 'Send' }));
  expect(await screen.findByText('A short revision.')).toBeVisible();
  const chat = calls.find((call) => call.path.endsWith('/chat/stream'));
  expect(JSON.parse(String(chat?.body))).toMatchObject({
    model: anotherModel,
    useAppTools: false,
    context: null,
    messages: [{ role: 'user', content: 'Revise this paragraph.' }],
    selectedText: 'The first draft.',
  });
  expect(calls.some((call) => call.path === '/api/documents/text')).toBe(false);
  await user.click(screen.getByRole('button', { name: 'Save reply to Library' }));
  expect(await screen.findByRole('link', { name: 'Open saved draft' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Close assistant' }));
  await open(user);
  expect(screen.getByText('A short revision.')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Clear chat' }));
  expect(screen.queryByText('A short revision.')).toBeNull();
});

it('requires an app tool grant and trusted review before applying a proposed action', async () => {
  const { calls } = mockApi({
    ...verifiedTools,
    ['POST ' + path('/chat/stream')]: () =>
      assistantStream(
        {
          content: 'Review the proposed action.',
          proposals: [
            {
              ticket: 'a'.repeat(64),
              tool: 'create_manuscript',
              title: 'Create a manuscript?',
              preview: 'The Moon Gate',
            },
          ],
        },
        [{ type: 'working' }],
      ),
    ['POST ' + path('/tools/decision')]: {
      content: 'Created The Moon Gate.',
      results: [{ tool: 'create_manuscript', status: 'completed', summary: 'A draft is ready.' }],
      actions: [{ kind: 'navigate', path: '/write/' + 'd'.repeat(32) }],
    },
  });
  const user = userEvent.setup();
  const { router } = renderWithApp(<AssistantLauncher />, { path: '/*' });
  await open(user);
  await user.click(await screen.findByRole('switch', { name: 'Use app tools' }));
  await user.type(
    screen.getByLabelText('Ask the assistant'),
    'Create a manuscript called The Moon Gate.',
  );
  await user.click(screen.getByRole('button', { name: 'Send' }));
  await user.click(await screen.findByRole('button', { name: 'Review action' }));
  expect(calls.some(({ path: entry }) => entry.endsWith('/tools/decision'))).toBe(false);
  const dialog = screen.getByRole('dialog', { name: 'Create a manuscript?' });
  expect(within(dialog).getByText('The Moon Gate')).toBeVisible();
  await user.click(within(dialog).getByRole('button', { name: 'Approve action' }));
  expect(await screen.findByText('Created The Moon Gate.')).toBeVisible();
  expect(screen.getByText('A draft is ready.')).toBeVisible();
  expect(router.state.location.pathname).toBe('/write/' + 'd'.repeat(32));
});

it('serializes review with chat, retries a failed decision, and rejects an invalid navigation', async () => {
  const declineTicket = 'b'.repeat(64);
  const navigationTicket = 'c'.repeat(64);
  let offline = true;
  let resolveDecision!: () => void;
  const inFlight = new Promise<void>((resolve) => {
    resolveDecision = resolve;
  });
  let chats = 0;
  const { calls } = mockApi({
    ...verifiedTools,
    ['POST ' + path('/chat/stream')]: (_url: URL, request: RequestInit) => {
      if (++chats > 1) {
        return new Promise<Response>((_, reject) => {
          request.signal?.addEventListener(
            'abort',
            () => reject(new DOMException('Stopped', 'AbortError')),
            { once: true },
          );
        });
      }
      return assistantStream({
        content: 'Two proposed actions.',
        proposals: [
          {
            ticket: declineTicket,
            tool: 'create_manuscript',
            title: 'Create a draft?',
            preview: 'The Moon Gate',
          },
          {
            ticket: navigationTicket,
            tool: 'open_screen',
            title: 'Open voices?',
            preview: 'Navigate to Voices',
          },
        ],
      });
    },
    ['POST ' + path('/tools/decision')]: async (_url: URL, request: RequestInit) => {
      if (offline) {
        await inFlight;
        return json({ error: { code: 'offline', message: 'Couldn’t record the choice.' } }, 503);
      }
      const { approve } = JSON.parse(String(request.body)) as { approve: boolean };
      return approve
        ? {
            content: '',
            actions: [{ kind: 'navigate', path: '/library/unknown' }],
            results: [{ tool: 'open_screen', status: 'failed', summary: 'Review this address.' }],
          }
        : {
            content: '',
            results: [{ tool: 'create_manuscript', status: 'declined', summary: 'Draft skipped.' }],
          };
    },
  });
  const user = userEvent.setup();
  const { router } = renderWithApp(<AssistantLauncher />);
  await open(user);
  await user.click(await screen.findByRole('switch', { name: 'Use app tools' }));
  await user.type(screen.getByLabelText('Ask the assistant'), 'Create a draft and open voices.');
  await user.click(screen.getByRole('button', { name: 'Send' }));
  const proposals = await screen.findAllByRole('button', { name: 'Review action' });
  await user.type(screen.getByLabelText('Ask the assistant'), 'A separate question.');
  await user.click(screen.getByRole('button', { name: 'Send' }));
  for (const button of proposals) expect(button).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Stop reply' }));
  await waitFor(() => expect(proposals[0]).toBeEnabled());
  const send = screen.getByRole('button', { name: 'Send' });
  await user.click(proposals[0]!);
  const decline = within(screen.getByRole('dialog', { name: 'Create a draft?' }));
  const declineAction = decline.getByRole('button', { name: 'Decline action' });
  await user.click(declineAction);
  await waitFor(() => expect(declineAction).toBeDisabled());
  expect(send).toBeDisabled();
  fireEvent.submit(send.closest('form')!);
  expect(chats).toBe(2);
  await user.keyboard('{Escape}');
  expect(declineAction).toBeVisible();
  resolveDecision();
  expect(await screen.findByText('Couldn’t record the choice.')).toBeInTheDocument();
  offline = false;
  await user.click(decline.getByRole('button', { name: 'Decline action' }));
  expect(await screen.findByText('Declined')).toBeVisible();
  expect(screen.getByText('Draft skipped.')).toBeVisible();
  await waitFor(() =>
    expect(screen.getByRole('heading', { name: 'TTSNative Assistant' })).toHaveFocus(),
  );
  const remaining = screen.getByRole('button', { name: 'Review action' });
  await user.click(remaining);
  await user.click(
    within(screen.getByRole('dialog', { name: 'Open voices?' })).getByRole('button', {
      name: 'Approve action',
    }),
  );
  expect(await screen.findByText('Needs attention')).toBeVisible();
  expect(screen.getByText('The approved navigation could not be opened.')).toBeVisible();
  expect(router.state.location.pathname).toBe('/');
  expect(
    calls
      .filter(({ path: entry }) => entry.endsWith('/tools/decision'))
      .map(({ body }) => {
        const { approve, ticket } = JSON.parse(String(body)) as {
          approve: boolean;
          ticket: string;
        };
        return { approve, ticket };
      }),
  ).toEqual([
    { ticket: declineTicket, approve: false },
    { ticket: declineTicket, approve: false },
    { ticket: navigationTicket, approve: true },
  ]);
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

it('reloads failed preferences and lets the owner hide the bubble', async () => {
  let settingsAvailable = false;
  mockApi({
    ['GET ' + path('/settings')]: () =>
      settingsAvailable
        ? { enabled: false }
        : json({ error: { code: 'offline', message: 'Settings are unavailable.' } }, 503),
    ['PUT ' + path('/settings')]: (_: URL, init: RequestInit) => JSON.parse(String(init.body)),
  });
  const user = userEvent.setup();
  renderWithApp(
    <>
      <AssistantSection />
      <AssistantLauncher />
    </>,
  );
  const toggle = screen.getByRole('switch', { name: 'Show assistant button' });
  expect(await screen.findByText('Settings are unavailable.')).toBeVisible();
  expect(toggle).toBeDisabled();
  settingsAvailable = true;
  await user.click(screen.getByRole('button', { name: 'Reload assistant settings' }));
  await waitFor(() => expect(toggle).toBeEnabled());
  await user.click(toggle);
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'TTSNative Assistant' })).toBeNull(),
  );
});

it('lets the owner turn off saved chat, verified actions and inference independently', async () => {
  const settings = path('/settings');
  const configured = {
    enabled: true,
    allowAppActions: true,
    rememberChat: true,
    selectedModel: model,
    selectedProvider: 'ollama',
  };
  const { calls } = mockApi({
    ['GET ' + settings]: configured,
    ['PUT ' + settings]: (_url: URL, request: RequestInit) => JSON.parse(String(request.body)),
  });
  const user = userEvent.setup();
  renderWithApp(<AssistantSection />);
  const remember = screen.getByRole('switch', { name: 'Save the current chat on this computer' });
  const actions = await screen.findByRole('switch', { name: 'Allow verified app actions' });
  await user.click(remember);
  await waitFor(() => expect(remember).not.toBeChecked());
  expect(actions).toBeChecked();
  await user.click(actions);
  await waitFor(() => expect(actions).not.toBeChecked());
  await user.click(screen.getByRole('switch', { name: 'Allow writing model' }));
  expect(await screen.findByText(/App commands are ready to use/)).toBeVisible();
  const saved = calls
    .filter(({ method }) => method === 'PUT')
    .map(({ body }) => JSON.parse(String(body)));
  expect(saved).toEqual([
    { showLauncher: true, ...configured, rememberChat: false },
    { showLauncher: true, ...configured, rememberChat: false, allowAppActions: false },
    {
      showLauncher: true,
      ...configured,
      rememberChat: false,
      allowAppActions: false,
      enabled: false,
    },
  ]);
});

it('keeps verified app actions unavailable with an active custom writing provider', async () => {
  mockApi({
    ['GET ' + path('/settings')]: {
      enabled: true,
      selectedProvider: 'custom',
      selectedModel: model,
      allowAppActions: true,
    },
  });
  renderWithApp(<AssistantSection />);
  expect(await screen.findByRole('switch', { name: 'Allow writing model' })).toBeChecked();
  expect(screen.queryByRole('switch', { name: 'Allow verified app actions' })).toBeNull();
});
