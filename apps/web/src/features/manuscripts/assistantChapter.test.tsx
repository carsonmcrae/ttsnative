// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify that inserting assistant text is a deliberate edit to the current chapter.
 * Scope: Exact chapter, text preservation, size limits, and availability across editor states.
 * Does NOT belong: Model inference, durable draft storage, or the assistant opt-in controller.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { AssistantLauncher } from '@/features/assistant/AssistantLauncher';
import { assistantStream, runtimeSetup } from '@/test/assistant';
import { json, mockApi, renderWithApp } from '@/test/render';
import { ChapterInsertionProvider } from './ChapterInsertion';
import { CHAPTER_TEXT_LIMIT, type Manuscript, type ManuscriptWrite } from './manuscriptData';
import ManuscriptsPage from './ManuscriptsPage';

const item: Manuscript = {
  id: 'd'.repeat(32),
  title: 'Midnight at the Harbour',
  author: '',
  revision: 1,
  updatedAt: '2026-12-02T00:00:00Z',
  createdAt: '2026-12-02T00:00:00Z',
  createdAtInferred: false,
  wordCount: 8,
  chapterCount: 2,
  chapters: [
    { id: 'e'.repeat(32), title: 'The Gate', text: 'The bell rings.' },
    { id: 'f'.repeat(32), title: 'The Pier', text: 'The water turns still.' },
  ],
};
const reply = '**Keep the lamp lit.**';
const manuscriptPath = '/api/manuscripts/' + item.id;
const chapterText = () => screen.getByLabelText('Chapter text');
const insertButton = () => screen.getByRole('button', { name: 'Insert reply in chapter' });

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

function holdResponse() {
  let release!: (data: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    release = resolve;
  });
  return { pending, release };
}

async function openAssistant(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'TTSNative Assistant' }));
  expect(screen.getByRole('textbox', { name: 'Ask the assistant' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Use a writing model' }));
}

async function openWithReply(overrides: Record<string, unknown> = {}) {
  const server = mockApi({
    'GET /api/local-assistant/settings': { enabled: true },
    'GET /api/local-assistant/setup': runtimeSetup(),
    'POST /api/local-assistant/chat/stream': () => assistantStream({ content: reply }),
    'GET /api/manuscripts': [],
    [`GET ${manuscriptPath}`]: item,
    ...overrides,
  });
  renderWithApp(
    <ChapterInsertionProvider>
      <ManuscriptsPage />
      <AssistantLauncher />
    </ChapterInsertionProvider>,
    { path: '/write/:manuscriptId?', route: '/write/' + item.id },
  );
  const user = userEvent.setup();
  await openAssistant(user);
  expect(screen.queryByRole('button', { name: 'Insert reply in chapter' })).not.toBeInTheDocument();
  await screen.findByRole('combobox', { name: 'Writing model' });
  await user.type(screen.getByLabelText('Ask the assistant'), 'Suggest a new line.');
  await user.click(screen.getByRole('button', { name: 'Send' }));
  expect(await screen.findByText(reply)).toBeVisible();
  return { user, calls: server.calls };
}

it('appends only on request to the currently chosen chapter and saves only when requested', async () => {
  const { pending, release } = holdResponse();
  let sent: ManuscriptWrite | undefined;
  const { user, calls } = await openWithReply({
    [`PUT ${manuscriptPath}`]: (_: URL, init: RequestInit) => {
      sent = JSON.parse(String(init.body)) as ManuscriptWrite;
      return pending;
    },
  });
  await user.click(await screen.findByRole('checkbox', { name: 'Autosave' }));
  expect(chapterText()).toHaveTextContent('The bell rings.');
  const chapters = within(screen.getByRole('navigation', { name: 'Chapters' }));
  await user.click(chapters.getByRole('button', { name: /The Pier/ }));
  expect(insertButton()).toHaveAccessibleDescription('Appends to The Pier.');
  await user.click(insertButton());
  await user.click(screen.getByRole('button', { name: 'Markdown source' }));
  expect(chapterText()).toHaveValue('The water turns still.\n\n' + reply);
  expect(screen.getByText('Reply inserted. Save the draft to keep it.')).toBeVisible();
  expect(calls.some(({ method }) => method === 'PUT')).toBe(false);
  expect(calls.some(({ path }) => path === '/api/documents/text')).toBe(false);
  const chat = calls.find(({ path }) => path === '/api/local-assistant/chat/stream');
  expect(JSON.parse(String(chat?.body))).toMatchObject({ selectedText: '' });

  await user.click(chapters.getByRole('button', { name: /The Gate/ }));
  expect(chapterText()).toHaveTextContent('The bell rings.');
  expect(screen.queryByText('Reply inserted. Save the draft to keep it.')).not.toBeInTheDocument();
  await user.click(chapters.getByRole('button', { name: 'Add chapter' }));
  await user.click(insertButton());
  await user.click(screen.getByRole('button', { name: 'Markdown source' }));
  expect(chapterText()).toHaveValue(reply);

  await user.click(screen.getByRole('button', { name: 'Save draft' }));
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: 'Insert reply in chapter' }),
    ).not.toBeInTheDocument(),
  );
  expect(sent?.chapters.map(({ text }) => text)).toEqual([
    'The bell rings.',
    'The water turns still.\n\n' + reply,
    reply,
  ]);
  release(json({ ...item, ...sent, revision: 2 }));
  expect(await screen.findByRole('button', { name: 'Insert reply in chapter' })).toBeVisible();
  await user.click(screen.getByRole('link', { name: 'All manuscripts' }));
  expect(await screen.findByText('No manuscripts yet')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Insert reply in chapter' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save reply to Library' })).toBeVisible();
});

it('leaves an over-limit chapter intact and describes the currently unnamed chapter', async () => {
  const nearLimit = 'a'.repeat(CHAPTER_TEXT_LIMIT - 1);
  const { user } = await openWithReply({
    [`GET ${manuscriptPath}`]: {
      ...item,
      chapters: [{ ...item.chapters[0]!, text: nearLimit }],
    },
  });
  await user.clear(screen.getByLabelText('Chapter title'));
  expect(insertButton()).toHaveAccessibleDescription('Appends to Untitled chapter.');
  await user.click(insertButton());
  expect(screen.getByText(/This chapter is too long to fit the reply/)).toBeVisible();
  expect(chapterText()).toHaveTextContent(nearLimit);
});

it('guards chat submission and includes only recent history that fits the context budget', async () => {
  const models = holdResponse();
  const first = holdResponse();
  const firstReply = 'a'.repeat(8000);
  const secondReply = 'b'.repeat(7990);
  const thirdQuestion = 'c'.repeat(7990);
  const excerpt = 'd'.repeat(7990);
  const responses = [
    first.pending,
    assistantStream({ content: secondReply }),
    json({ error: { code: 'model_error', message: 'The local model stopped.' } }, 503),
    assistantStream({ content: 'A final reply.' }),
  ];
  const { calls } = mockApi({
    'GET /api/local-assistant/settings': { enabled: true },
    'GET /api/local-assistant/setup': () => models.pending,
    'POST /api/local-assistant/chat/stream': () => responses.shift(),
  });
  const posted = () => calls.filter(({ path }) => path.endsWith('/chat/stream'));
  renderWithApp(<AssistantLauncher />);
  const user = userEvent.setup();
  await openAssistant(user);
  expect(screen.queryByRole('textbox', { name: 'Ask the assistant' })).toBeNull();
  expect(posted()).toHaveLength(0);

  models.release(json(runtimeSetup()));
  await screen.findByRole('combobox', { name: 'Writing model' });
  const input = screen.getByLabelText('Ask the assistant');
  const send = () => screen.getByRole('button', { name: 'Send' });
  const form = send().closest('form')!;
  fireEvent.change(input, { target: { value: ' ' } });
  fireEvent.submit(form);
  expect(posted()).toHaveLength(0);
  fireEvent.change(input, { target: { value: 'First request.' } });
  await user.click(send());
  expect(await screen.findByRole('button', { name: 'Stop reply' })).toBeVisible();
  fireEvent.submit(form);
  expect(posted()).toHaveLength(1);
  first.release(assistantStream({ content: firstReply }));
  expect(await screen.findByText(firstReply)).toBeInTheDocument();

  fireEvent.change(input, { target: { value: 'Follow up.' } });
  await user.click(send());
  expect(await screen.findByText(secondReply)).toBeInTheDocument();
  await user.click(screen.getByText('Share context'));
  fireEvent.change(screen.getByLabelText('Manuscript excerpt'), { target: { value: excerpt } });
  fireEvent.change(input, { target: { value: thirdQuestion } });
  await user.click(send());
  expect(await screen.findByRole('alert')).toHaveTextContent('The local model stopped.');
  expect(input).toHaveValue(thirdQuestion);
  await user.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('A final reply.')).toBeInTheDocument();
  expect(posted()).toHaveLength(4);
  expect(JSON.parse(String(posted()[3]?.body))).toMatchObject({
    model: 'writer:small',
    messages: [
      { role: 'user', content: 'Follow up.' },
      { role: 'assistant', content: secondReply },
      { role: 'user', content: thirdQuestion },
    ],
    selectedText: excerpt,
  });
});
