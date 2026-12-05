// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Test floating assistant behavior through its normal React controls.
 * Scope: Accessible resizing, modal dismissal, local stream recovery, and remembered chat.
 * Does NOT belong: Live model installation, inference benchmarks, or server tool authorization.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import {
  ChapterInsertionProvider,
  useEditableChapter,
} from '@/features/manuscripts/ChapterInsertion';
import { usePlayer } from '@/features/player/PlayerProvider';
import { anotherModel, assistantStream, model, runtimeSetup } from '@/test/assistant';
import { documentDetail, json, mockApi, renderWithApp } from '@/test/render';
import { AssistantLauncher } from './AssistantLauncher';
import { type AssistantTurn, streamAssistant } from './queries';

const BASE = '/api/local-assistant';
const SETTINGS = BASE + '/settings';
const HISTORY = BASE + '/conversation';
const STREAM = BASE + '/chat/stream';

function mount(
  routes: Record<string, unknown> = {},
  route = '/',
  withHost = (assistant: ReactNode) => assistant,
) {
  const api = mockApi({
    ['GET ' + SETTINGS]: { enabled: true },
    ['GET ' + BASE + '/setup']: runtimeSetup(),
    ...routes,
  });
  const app = renderWithApp(withHost(<AssistantLauncher />), {
    path: route.split(/[?#]/u)[0] ?? '/',
    route,
  });
  const user = userEvent.setup();
  const open = async (mode: 'commands' | 'model' = 'model') => {
    await user.click(await screen.findByRole('button', { name: 'TTSNative Assistant' }));
    const panel = within(await screen.findByRole('dialog', { name: 'TTSNative Assistant' }));
    if (mode === 'model') {
      await user.click(panel.getByRole('button', { name: 'Use a writing model' }));
      await panel.findByRole('combobox', { name: 'Writing model' });
    }
    return panel;
  };
  return { ...api, ...app, user, open };
}

function streamed() {
  let output!: ReadableStreamDefaultController<Uint8Array>;
  const encoder = new TextEncoder();
  return {
    body: new ReadableStream<Uint8Array>({
      start(controller) {
        output = controller;
      },
    }),
    chunk: (text: string) => output.enqueue(encoder.encode(text)),
    stop: () => output.error(new DOMException('Request canceled', 'AbortError')),
  };
}

async function submitPrompt(
  assistant: ReturnType<typeof within>,
  user: ReturnType<typeof userEvent.setup>,
  prompt: string,
  response: string,
) {
  fireEvent.change(await assistant.findByLabelText('Ask the assistant'), {
    target: { value: prompt },
  });
  await user.click(assistant.getByRole('button', { name: 'Send' }));
  expect(await assistant.findByText(response)).toBeVisible();
}

it('focuses the assistant and supports bounded resizing from keyboard and pointer', async () => {
  const { open, user } = mount();
  const assistant = await open('commands');
  const dialog = screen.getByRole('dialog', { name: 'TTSNative Assistant' });
  expect(assistant.getByRole('heading')).toHaveFocus();
  const size = (axis: string) => dialog.style.getPropertyValue('--assistant-' + axis);
  expect(size('width')).toBe('448px');
  await user.click(assistant.getByRole('button', { name: 'Expand assistant' }));
  expect(size('width')).toBe('672px');
  await user.click(assistant.getByRole('button', { name: 'Restore assistant size' }));
  expect(size('height')).toBe('auto');

  const grip = assistant.getByRole('button', { name: 'Resize assistant with arrow keys' });
  vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 448, 500));
  fireEvent.keyDown(grip, { key: 'ArrowUp' });
  expect(size('height')).toBe('524px');
  fireEvent.keyDown(grip, { key: 'ArrowRight', shiftKey: true });
  expect(size('width')).toBe('368px');
  fireEvent.keyDown(grip, { key: 'PageDown' });
  expect(size('width')).toBe('368px');

  Object.defineProperty(grip, 'setPointerCapture', { value: vi.fn() });
  fireEvent.pointerDown(grip, { button: 2, pointerId: 1 });
  fireEvent.pointerMove(grip, { clientX: 700, clientY: 800, pointerId: 1 });
  expect(size('width')).toBe('368px');
  fireEvent.pointerDown(grip, { button: 0, clientX: 100, clientY: 200, pointerId: 2 });
  expect(grip.setPointerCapture).toHaveBeenCalledWith(2);
  fireEvent.pointerMove(grip, { clientX: 900, clientY: 1000, pointerId: 2 });
  expect(size('width')).toBe('360px');
  expect(size('height')).toBe('320px');
  fireEvent.pointerMove(grip, { clientX: -900, clientY: -1000, pointerId: 2 });
  expect(size('width')).toBe('880px');
  expect(size('height')).toBe('860px');
  fireEvent.lostPointerCapture(grip, { pointerId: 2 });
  fireEvent.pointerMove(grip, { clientX: 100, clientY: 200, pointerId: 2 });
  expect(size('width')).toBe('880px');

  const input = await assistant.findByRole('textbox', { name: 'Ask the assistant' });
  input.addEventListener('keydown', (event) => event.preventDefault(), { once: true });
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(dialog).toBeVisible();
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(dialog).not.toBeVisible();
  expect(screen.getByRole('button', { name: 'TTSNative Assistant' })).toHaveFocus();
});

it('starts setup from Settings with the launcher hidden, and preserves other URL state on dismissal', async () => {
  let detected = false;
  const { router, user } = mount(
    {
      ['GET ' + SETTINGS]: { enabled: false, showLauncher: false },
      ['GET ' + BASE + '/setup']: () =>
        detected
          ? runtimeSetup('ready', [], false)
          : json({ error: { code: 'unavailable', message: 'Runtime detection failed.' } }, 503),
    },
    '/settings?assistant=setup&from=privacy#local-assistant',
  );
  expect(await screen.findByText('Runtime detection failed.')).toBeVisible();
  detected = true;
  await user.click(screen.getByRole('button', { name: 'Check again' }));
  expect(await screen.findByText('Ollama is running in local-only mode.')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Close assistant' }));
  await waitFor(() => expect(router.state.location.search).toBe('?from=privacy'));
  expect(router.state.location.hash).toBe('#local-assistant');
  expect(screen.queryByRole('button', { name: 'TTSNative Assistant' })).not.toBeInTheDocument();
});

it('keeps chat after a failed setup preference save and permits another attempt', async () => {
  let blocked = true;
  const { open, user } = mount({
    ['PUT ' + SETTINGS]: (_url: URL, request: RequestInit) =>
      blocked
        ? json(
            { error: { code: 'unavailable', message: 'Settings are temporarily read only.' } },
            503,
          )
        : JSON.parse(String(request.body)),
    ['POST ' + STREAM]: () => assistantStream({ content: 'A story for autumn.' }),
  });
  const assistant = await open();
  await user.type(await assistant.findByLabelText('Ask the assistant'), 'Suggest a story.');
  await user.click(assistant.getByRole('button', { name: 'Send' }));
  expect(await assistant.findByText('A story for autumn.')).toBeVisible();

  await user.click(assistant.getByRole('button', { name: 'Manage models' }));
  const enable = await assistant.findByRole('button', { name: 'Use for writing only' });
  await user.click(enable);
  expect(await assistant.findByText('Settings are temporarily read only.')).toBeVisible();
  blocked = false;
  await user.click(enable);
  expect(await assistant.findByText('A story for autumn.')).toBeVisible();
  expect(assistant.getByRole('textbox', { name: 'Ask the assistant' })).toBeVisible();
});

it('streams progress, stops on request, and retries the same draft after a server error', async () => {
  const partial = streamed();
  let attempts = 0;
  let aborted = false;
  const { open, user, calls } = mount({
    ['POST ' + STREAM]: (_url: URL, request: RequestInit) => {
      attempts++;
      if (attempts === 2)
        return new Response(
          '{"type":"error","code":"retry","message":"The selected model is busy."}\n',
        );
      if (attempts === 3) return assistantStream({ content: 'The path is open.' });
      request.signal?.addEventListener(
        'abort',
        () => {
          partial.stop();
          aborted = true;
        },
        { once: true },
      );
      return new Response(partial.body);
    },
  });
  const assistant = await open();
  const input = await assistant.findByLabelText('Ask the assistant');
  await user.type(input, 'Write a sentence.');
  await user.click(assistant.getByRole('button', { name: 'Send' }));
  expect(await assistant.findByText('Preparing a reply…')).toBeVisible();
  await act(() => {
    partial.chunk('{"type":"heartbeat"}\n');
    partial.chunk('{"type":"tok');
    partial.chunk('en","text":"The pa"}\n{"type":"working"}\n');
  });
  expect(await assistant.findByText('The pa')).toBeVisible();
  expect(assistant.getByText('Checking app actions…')).toBeVisible();
  expect(assistant.getByRole('combobox', { name: 'Writing model' })).toBeDisabled();
  expect(assistant.getByRole('button', { name: 'Clear chat' })).toBeDisabled();
  await user.click(assistant.getByRole('button', { name: 'Stop reply' }));
  await waitFor(() => expect(aborted).toBe(true));
  expect(input).toHaveValue('Write a sentence.');
  expect(assistant.queryByText('The pa')).not.toBeInTheDocument();
  await user.click(assistant.getByRole('button', { name: 'Send' }));
  expect(await assistant.findByRole('alert')).toHaveTextContent('The selected model is busy.');
  await user.click(assistant.getByRole('button', { name: 'Retry' }));
  expect(await assistant.findByText('The path is open.')).toBeVisible();
  expect(input).toHaveValue('');
  const requests = calls.filter(({ path }) => path === STREAM);
  expect(requests.map(({ body }) => JSON.parse(String(body)).messages)).toEqual(
    Array.from({ length: 3 }, () => [{ role: 'user', content: 'Write a sentence.' }]),
  );
});

it.each([
  ['an empty response', () => new Response(null, { status: 204 }), 'did not return a response'],
  [
    'an incomplete response',
    () => new Response('{"type":"token","text":"One line"}\n'),
    'stopped before it could reply',
  ],
  [
    'a final record with no terminator',
    () => new Response('{"type":"result","reply":{"content":"Unframed"}}'),
    'stopped before it could reply',
  ],
  ['an oversized response', () => new Response('x'.repeat(512001)), 'sent too much information'],
])('rejects %s at the model stream boundary', async (_, respond, message) => {
  mockApi({ ['POST ' + STREAM]: respond });
  const request: AssistantTurn = {
    model,
    provider: 'ollama',
    conversationId: 'a'.repeat(32),
    selectedText: '',
    useAppTools: false,
    messages: [{ role: 'user', content: 'Please continue.' }],
  };
  await expect(streamAssistant(request, new AbortController().signal, vi.fn())).rejects.toThrow(
    message,
  );
});

it('retains remembered history across model switches and clears the saved copy on request', async () => {
  const id = 'a'.repeat(32);
  const previous = [
    { role: 'user', content: 'My first question.' },
    { role: 'assistant', content: 'An earlier idea.' },
  ];
  const { open, user, calls } = mount(
    {
      ['GET ' + SETTINGS]: { enabled: true, rememberChat: true, selectedModel: anotherModel },
      ['PUT ' + SETTINGS]: (_url: URL, request: RequestInit) => JSON.parse(String(request.body)),
      ['GET ' + BASE + '/setup']: runtimeSetup('ready', [model, anotherModel]),
      ['GET ' + HISTORY]: { id, turns: previous },
      ['PUT ' + HISTORY]: (_url: URL, request: RequestInit) => JSON.parse(String(request.body)),
      ['POST ' + STREAM]: () => assistantStream({ content: 'A new suggestion.' }),
    },
    '/library',
  );
  const assistant = await open();
  expect(await assistant.findByText('An earlier idea.')).toBeVisible();
  const selector = assistant.getByRole('combobox', { name: 'Writing model' });
  expect(selector).toHaveValue(anotherModel);
  await user.selectOptions(selector, model);
  await user.type(assistant.getByLabelText('Ask the assistant'), 'Another question.');
  await user.click(assistant.getByRole('button', { name: 'Send' }));
  expect(await assistant.findByText('A new suggestion.')).toBeVisible();
  const request = calls.find(({ path }) => path === STREAM);
  const sent = [...previous, { role: 'user', content: 'Another question.' }];
  expect(JSON.parse(String(request?.body))).toMatchObject({
    model,
    conversationId: id,
    context: { screen: 'library' },
    messages: sent,
  });
  await waitFor(() =>
    expect(calls.some(({ method, path }) => method === 'PUT' && path === HISTORY)).toBe(true),
  );
  await user.click(assistant.getByRole('button', { name: 'Clear chat' }));
  await waitFor(() => {
    const saved = calls.filter(({ method, path }) => method === 'PUT' && path === HISTORY);
    expect(saved.map(({ body }) => JSON.parse(String(body)))).toEqual([
      { id, turns: [...sent, { role: 'assistant', content: 'A new suggestion.' }] },
      { id: null, turns: [] },
    ]);
  });
  expect(assistant.queryByText('An earlier idea.')).not.toBeInTheDocument();
});

it('preserves stored chat when the first read fails and restores it on retry', async () => {
  let restore!: (response: Response) => void;
  const loading = new Promise<Response>((resolve) => {
    restore = resolve;
  });
  let checks = 0;
  const { open, user, calls } = mount({
    ['GET ' + SETTINGS]: { enabled: true, rememberChat: true },
    ['GET ' + HISTORY]: () =>
      ++checks === 1
        ? loading
        : {
            id: 'a'.repeat(32),
            turns: [{ role: 'assistant', content: 'Your saved writing notes.' }],
          },
  });
  const assistant = await open();
  expect(await assistant.findByText('Loading saved chat…')).toBeVisible();
  expect(assistant.queryByRole('button', { name: 'Clear chat' })).not.toBeInTheDocument();
  await act(() =>
    restore(json({ error: { code: 'offline', message: 'Saved chat is unavailable.' } }, 503)),
  );
  expect(await assistant.findByRole('alert')).toHaveTextContent('Saved chat is unavailable.');
  expect(assistant.queryByRole('button', { name: 'Send' })).not.toBeInTheDocument();
  expect(calls.filter(({ method, path }) => method !== 'GET' && path.startsWith(BASE))).toEqual([]);
  await user.click(assistant.getByRole('button', { name: 'Retry saved chat' }));
  expect(await assistant.findByText('Your saved writing notes.')).toBeVisible();
  expect(assistant.getByRole('textbox', { name: 'Ask the assistant' })).toBeVisible();
});

it('orders remembered chat writes and gives a fresh turn a new conversation ID after Clear', async () => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const originalId = 'b'.repeat(32);
  let replies = 0;
  let writes = 0;
  const { open, user, calls } = mount({
    ['GET ' + SETTINGS]: { enabled: true, rememberChat: true },
    ['GET ' + HISTORY]: { id: originalId, turns: [] },
    ['POST ' + STREAM]: () => assistantStream({ content: 'Reply ' + String(++replies) }),
    ['PUT ' + HISTORY]: async (_url: URL, request: RequestInit) => {
      if (++writes === 1) await pending;
      return JSON.parse(String(request.body));
    },
  });
  const assistant = await open();
  await submitPrompt(assistant, user, 'My first prompt.', 'Reply 1');
  await waitFor(() => expect(writes).toBe(1));
  await user.click(assistant.getByRole('button', { name: 'Clear chat' }));
  await submitPrompt(assistant, user, 'My fresh prompt.', 'Reply 2');
  const streams = calls
    .filter(({ path }) => path === STREAM)
    .map(({ body }) => JSON.parse(String(body)) as AssistantTurn);
  expect(streams[0]?.conversationId).toBe(originalId);
  expect(streams[1]?.conversationId).toMatch(/^[0-9a-f]{32}$/u);
  expect(streams[1]?.conversationId).not.toBe(originalId);
  expect(streams[1]?.messages).toEqual([{ role: 'user', content: 'My fresh prompt.' }]);
  expect(writes).toBe(1);

  await act(() => release());
  await waitFor(() => expect(writes).toBe(3));
  const saved = calls
    .filter(({ method, path }) => method === 'PUT' && path === HISTORY)
    .map(({ body }) => JSON.parse(String(body)));
  expect(saved.map(({ id }) => id)).toEqual([originalId, null, streams[1]?.conversationId]);
  expect(saved[2].turns).toEqual([
    ...streams[1]!.messages,
    { role: 'assistant', content: 'Reply 2' },
  ]);
});

const sampleId = 'c'.repeat(32);
it.each([
  ['/voices', { screen: 'voices' }],
  ['/settings', { screen: 'settings' }],
  ['/write', { screen: 'write', manuscriptId: null, chapterId: null }],
  ['/write/' + sampleId, { screen: 'write', manuscriptId: sampleId, chapterId: null }],
  [
    '/read/' + sampleId,
    { screen: 'reader', documentId: sampleId, sectionIndex: null, segmentIndex: null },
  ],
])('sends only the visible screen coordinates in %s', async (route, context) => {
  const { open, user, calls } = mount(
    {
      ['POST ' + STREAM]: () => assistantStream({ content: 'I can help with that.' }),
    },
    route,
  );
  const assistant = await open();
  await submitPrompt(assistant, user, 'Where am I?', 'I can help with that.');
  const request = calls.find(({ path }) => path === STREAM);
  expect(JSON.parse(String(request?.body))).toMatchObject({ context, selectedText: '' });
});

function ReadingPosition({ sections }: Readonly<{ sections: boolean }>) {
  const { controller } = usePlayer();
  const doc = documentDetail({ id: sampleId });
  return (
    <button
      type="button"
      onClick={() =>
        void controller.load({ ...doc, sections: sections ? doc.sections : [] }, 2, false)
      }
    >
      Set reading position
    </button>
  );
}

it.each([true, false])(
  'shares the current reader position with section metadata %s',
  async (sections) => {
    const { user, calls, open } = mount(
      {
        ['POST ' + STREAM]: () => assistantStream({ content: 'Your current place.' }),
      },
      '/read/' + sampleId,
      (assistant) => (
        <>
          <ReadingPosition sections={sections} />
          {assistant}
        </>
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Set reading position' }));
    const assistant = await open();
    await submitPrompt(assistant, user, 'Where am I?', 'Your current place.');
    const request = calls.find(({ path }) => path === STREAM);
    expect(JSON.parse(String(request?.body))).toMatchObject({
      context: {
        screen: 'reader',
        documentId: sampleId,
        segmentIndex: 2,
        sectionIndex: sections ? 1 : null,
      },
    });
  },
);

const sampleChapter = {
  id: 'd'.repeat(32),
  title: 'Open Waters',
  text: 'Keep this manuscript private.',
};
const unchangedDraft = vi.fn();
function ActiveChapter() {
  useEditableChapter(sampleId, sampleChapter, false, unchangedDraft);
  return null;
}

it('shares the active chapter identity without including its actual prose', async () => {
  const { open, user, calls } = mount(
    {
      ['POST ' + STREAM]: () => assistantStream({ content: 'Here is a starting idea.' }),
    },
    '/write/' + sampleId,
    (assistant) => (
      <ChapterInsertionProvider>
        <ActiveChapter />
        {assistant}
      </ChapterInsertionProvider>
    ),
  );
  const assistant = await open();
  await user.click(await assistant.findByText('Share context'));
  expect(assistant.getByText(/Current screen: write · Open Waters/)).toBeVisible();
  await submitPrompt(assistant, user, 'Suggest a heading.', 'Here is a starting idea.');
  const request = calls.find(({ path }) => path === STREAM);
  expect(JSON.parse(String(request?.body))).toMatchObject({
    context: { screen: 'write', manuscriptId: sampleId, chapterId: sampleChapter.id },
    selectedText: '',
  });
  expect(String(request?.body)).not.toContain(sampleChapter.text);
  expect(unchangedDraft).not.toHaveBeenCalled();
});
