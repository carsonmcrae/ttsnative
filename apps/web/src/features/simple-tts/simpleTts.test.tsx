// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify that simple reading is editable, local and independent of the Library.
 * Scope: Bounded chunks, the compact voice choices, playback transport, and transient file intake.
 * Does NOT belong: Real inference or extractor format verification (Playwright and server tests).
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PlaybackController } from '@/features/player/controller';
import { stubDictation } from '@/test/dictation';
import { json, mockApi, PlayerSpy, preferences, renderWithApp, voice } from '@/test/render';
import SimpleTtsPage from './SimpleTtsPage';
import { createSimplePlayback, speechChunks, textFromPosition } from './simplePlayback';

const GEORGE = 'kokoro:bm_george';
const DEFAULT_PICKER = /Voice: Heart/;
const PASSAGE = 'The gate closes at dusk.';
const voices = [
  voice({ id: GEORGE, name: 'George', language: 'English (UK)', languageCode: 'en-gb' }),
  voice(),
  voice({ id: 'kokoro:ff_siwis', name: 'Siwis', language: 'French', languageCode: 'fr' }),
];
const fakeAudio = () =>
  new Response(null, { headers: { 'X-Audio-Url': '/api/audio/sample', 'X-Audio-Duration': '2' } });
const base = { 'GET /api/preferences': preferences, 'GET /api/voices': voices };

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setText(text: string) {
  fireEvent.change(screen.getByLabelText('Text to read'), { target: { value: text } });
}

it('keeps existing text and appends final local dictation', async () => {
  stubDictation('A spoken line.');
  mockApi(base);
  renderWithApp(<SimpleTtsPage />);
  setText('A typed line.\n\n');
  const user = userEvent.setup();
  const frame = vi.spyOn(globalThis, 'requestAnimationFrame').mockReturnValue(1);
  await user.click(screen.getByRole('button', { name: 'Dictate' }));
  const field = screen.getByLabelText<HTMLTextAreaElement>('Text to read');
  expect(field).toHaveValue('A typed line.\n\nA spoken line.');
  const positionAfterDictation = frame.mock.lastCall?.[0];
  expect(positionAfterDictation).toBeTypeOf('function');
  positionAfterDictation?.(1);
  expect(field.selectionStart).toBe(field.value.length);
  setText('Typed after dictation.');
  field.setSelectionRange(2, 2);
  positionAfterDictation?.(2);
  expect(field.selectionStart).toBe(2);
});

function mediaElement() {
  const media = vi.mocked(HTMLMediaElement.prototype.play).mock.contexts.at(-1);
  expect(media).toBeInstanceOf(HTMLAudioElement);
  return media as HTMLAudioElement;
}

it('moves between passages and queues only the selected start range for WAV export', async () => {
  const preview = `/api/voices/${preferences.defaultVoiceId}/preview`;
  const exportPath = '/api/simple-tts/export';
  const { calls } = mockApi({
    ...base,
    [`POST ${preview}`]: fakeAudio,
    [`POST ${exportPath}`]: { id: 'wav-job' },
  });
  const user = userEvent.setup();
  renderWithApp(<SimpleTtsPage />);
  const save = screen.getByRole('button', { name: 'Save as WAV' });
  expect(save).toBeDisabled();
  const sentence = 'The garden closes at dusk, and the caretaker checks that the gate is locked.';
  const text = `${sentence} `.repeat(6).trim();
  setText(text);
  await user.click(screen.getByRole('button', { name: /^Play$/ }));
  expect(await screen.findByText(/^Passage 1 of 2:/)).toBeVisible();
  const passages = screen.getByRole('combobox', { name: 'Passage' });
  await user.selectOptions(passages, '1');
  expect(await screen.findByText(/^Passage 2 of 2:/)).toHaveTextContent(sentence);
  await user.selectOptions(passages, '0');
  expect(await screen.findByText(/^Passage 1 of 2:/)).toBeVisible();

  const field = screen.getByLabelText<HTMLTextAreaElement>('Text to read');
  field.setSelectionRange(text.lastIndexOf(sentence), text.lastIndexOf(sentence));
  await user.selectOptions(screen.getByLabelText('Start reading from'), 'sentence');
  await user.click(save);
  expect(await screen.findByRole('link', { name: 'Open Exports' })).toHaveAttribute(
    'href',
    '/exports',
  );
  const queued = calls.find(({ path }) => path === exportPath);
  expect(queued?.query.get('voiceId')).toBe(preferences.defaultVoiceId);
  expect(queued?.body).toBe(JSON.stringify({ text: sentence }));
});

it('keeps the last wrapped sentence together across the preview limit', () => {
  const text = `All 60 pending change declarations are preserved. Desktop gains native safety checks and shares
the updated Reader and Writing Desk with the host browser. Paired phones use supported Reader
capabilities under existing LAN controls. The website gates unreleased feature claims and retains
the published download policy. User guides, acceptance checklists and automation dispositions
are recorded in the branch.`;
  const last =
    'User guides, acceptance checklists and automation dispositions are recorded in the branch.';
  expect(speechChunks(text)).toEqual([
    text.slice(0, text.indexOf('User guides')).replaceAll('\n', ' ').trim(),
    last,
  ]);
  expect(textFromPosition(text, text.indexOf('recorded'), true)).toBe(
    text.slice(text.indexOf('User guides')),
  );
  expect(speechChunks('First. Second.', true)).toEqual(['First.', 'Second.']);
});

it('fits long input into preview limits without dropping non-BMP characters or spoken words', () => {
  expect(speechChunks(' \n\t ')).toEqual([]);
  const text = 'First\n\n' + 'hello world '.repeat(29) + '📘'.repeat(880) + ' end';
  const chunks = speechChunks(text);
  expect(chunks.every((chunk) => Array.from(chunk).length <= 400)).toBe(true);
  expect(chunks.join('').replaceAll(/\s/g, '')).toBe(text.replaceAll(/\s/g, ''));
  expect(speechChunks('One' + ' '.repeat(840) + 'Two')).toEqual(['One', 'Two']);
  expect(speechChunks('a'.repeat(240) + ' b')).toEqual(['a'.repeat(240) + ' b']);
});

it('retains the passage and can retry a failed WAV export', async () => {
  const user = userEvent.setup();
  const { calls } = mockApi({
    ...base,
    'POST /api/simple-tts/export': vi
      .fn()
      .mockReturnValueOnce(
        json({ error: { code: 'disk_full', message: 'There is no space for this WAV.' } }, 507),
      )
      .mockReturnValue({ id: 'retry-job' }),
  });
  renderWithApp(<SimpleTtsPage />);
  setText(PASSAGE);
  const save = screen.getByRole('button', { name: 'Save as WAV' });
  await waitFor(() => expect(save).toBeEnabled());
  await user.click(save);
  expect(await screen.findByText('There is no space for this WAV.')).toBeVisible();
  expect(screen.getByLabelText('Text to read')).toHaveValue(PASSAGE);
  await user.click(save);
  expect(await screen.findByRole('link', { name: 'Open Exports' })).toBeVisible();
  expect(
    calls.filter(({ path }) => path === '/api/simple-tts/export').map(({ body }) => body),
  ).toEqual([JSON.stringify({ text: PASSAGE }), JSON.stringify({ text: PASSAGE })]);
});

it('allows listening from a paired browser while keeping WAV export on the host', async () => {
  vi.stubGlobal('location', new URL('https://reader.test/'));
  mockApi({ ...base, 'POST /api/voices/': fakeAudio });
  const user = userEvent.setup();
  renderWithApp(<SimpleTtsPage />);
  setText(PASSAGE);
  await user.click(await screen.findByRole('button', { name: 'Play' }));
  expect(await screen.findByText('Reading aloud')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Save as WAV' })).not.toBeInTheDocument();
});

it('keeps a deliberate clause break and handles starts at the end of the draft', async () => {
  const opening = 'A quiet walk by the sea '.repeat(11).trimEnd() + ',';
  const ending = 'the clouds gathered '.repeat(9).trimEnd() + '.';
  expect(speechChunks(opening + ' ' + ending)).toEqual([opening, ending]);
  const boundaryClause = 'wind '.repeat(79) + 'rose,';
  expect(boundaryClause).toHaveLength(400);
  expect(speechChunks(boundaryClause + ' and the clouds gathered.')).toEqual([
    boundaryClause,
    'and the clouds gathered.',
  ]);

  const draft = 'Read this sentence.';
  expect(textFromPosition(draft, draft.length, true)).toBe('');
  expect(textFromPosition(draft, undefined, true)).toBe(draft);
  const { controller, start } = createSimplePlayback(new Audio());
  await start('  \n', 'kokoro:af_heart');
  expect(controller.getState().status).toBe('idle');
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
});

it.each([
  ['beginning', 'Skip this sentence. Read this sentence.'],
  ['cursor', 'this sentence.'],
  ['sentence', 'Read this sentence.'],
])('starts at the %s and makes a short clip seekable', async (mode, expected) => {
  const path = '/api/voices/' + preferences.defaultVoiceId + '/preview';
  const { calls } = mockApi({ ...base, ['POST ' + path]: fakeAudio });
  const user = userEvent.setup();
  renderWithApp(<SimpleTtsPage />);
  const passage = 'Skip this sentence. Read this sentence.';
  setText(passage);
  const field = screen.getByLabelText<HTMLTextAreaElement>('Text to read');
  field.setSelectionRange(passage.indexOf('this', 20), passage.indexOf('this', 20));
  await user.selectOptions(screen.getByLabelText('Start reading from'), mode);
  await user.click(screen.getByRole('button', { name: 'Play' }));
  expect(await screen.findByText('Reading aloud')).toBeVisible();
  expect(calls.find((call) => call.path === path)?.body).toBe(
    JSON.stringify({ text: expected, pace: 1 }),
  );
  const slider = screen.getByRole('slider', { name: 'Position in audio' });
  slider.focus();
  await user.keyboard('{ArrowRight}');
  expect(mediaElement().currentTime).toBeCloseTo(0.1);
  await user.click(screen.getByRole('button', { name: 'Pause' }));
  slider.focus();
  await user.keyboard('{ArrowLeft}');
  expect(mediaElement().currentTime).toBe(0);
});

it('previews the chosen voice without using or saving the draft and can cancel or stop it', async () => {
  const endpoint = '/api/voices/' + GEORGE + '/preview';
  let complete: (response: Response) => void = () => {};
  const pending = new Promise<Response>((resolve) => {
    complete = resolve;
  });
  const { calls } = mockApi({
    ...base,
    ['POST ' + endpoint]: vi.fn().mockReturnValueOnce(pending).mockImplementation(fakeAudio),
  });
  const user = userEvent.setup();
  renderWithApp(<SimpleTtsPage />);
  await user.click(await screen.findByRole('button', { name: DEFAULT_PICKER }));
  await user.click(screen.getByRole('option', { name: /George/ }));
  await user.click(screen.getByRole('button', { name: 'Preview voice' }));
  await user.click(await screen.findByRole('button', { name: 'Cancel preview' }));
  await act(async () => complete(fakeAudio()));
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();

  await user.click(screen.getByRole('button', { name: 'Preview voice' }));
  await user.click(await screen.findByRole('button', { name: 'Stop preview' }));
  expect(screen.getByRole('button', { name: 'Preview voice' })).toBeEnabled();
  expect(screen.getByLabelText('Text to read')).toHaveValue('');
  expect(
    calls.filter(({ method }) => method === 'POST').map(({ path, body }) => [path, body]),
  ).toEqual(Array.from({ length: 2 }, () => [endpoint, JSON.stringify({ text: null, pace: 1 })]));
});

it('clears a failed preview when reading the draft succeeds', async () => {
  mockApi({
    ...base,
    'POST /api/voices/': vi
      .fn()
      .mockReturnValueOnce(new Response(null, { status: 503 }))
      .mockImplementation(fakeAudio),
  });
  const user = userEvent.setup();
  renderWithApp(<SimpleTtsPage />);
  await user.click(await screen.findByRole('button', { name: 'Preview voice' }));
  expect(await screen.findByText('Couldn’t play audio')).toBeVisible();

  setText(PASSAGE);
  await user.click(screen.getByRole('button', { name: /^Play$/ }));
  await screen.findByText('Reading aloud');
  expect(screen.queryByText('Couldn’t play audio')).not.toBeInTheDocument();
});

it('makes the full catalog searchable and reads with imported and Studio voices', async () => {
  const imported = voice({
    id: 'custom:imported',
    name: 'Imported reader',
    category: 'custom',
    engineId: 'chatterbox',
  });
  const designed = voice({
    id: 'custom:designed',
    name: 'Studio narrator',
    category: 'custom',
    engineId: 'qwen-designer',
  });
  const { calls } = mockApi({
    ...base,
    'GET /api/voices': [
      ...voices,
      imported,
      designed,
      voice({
        id: 'kokoro:ff_other',
        name: 'Another French voice',
        language: 'French',
        languageCode: 'fr',
      }),
      voice({
        id: 'piper:missing',
        name: 'Uninstalled voice',
        engineId: 'piper',
        available: false,
      }),
    ],
    'POST /api/voices/': fakeAudio,
  });
  const user = userEvent.setup();
  renderWithApp(<SimpleTtsPage />);
  setText(PASSAGE);
  await user.click(await screen.findByRole('button', { name: DEFAULT_PICKER }));
  expect(screen.getByText('Your voices')).toBeVisible();
  expect(screen.getByRole('option', { name: /Another French voice/ })).toBeEnabled();
  expect(screen.getByRole('option', { name: /Uninstalled voice/ })).toBeDisabled();
  await user.type(screen.getByRole('textbox', { name: 'Search voices' }), 'imported');
  await user.click(screen.getByRole('option', { name: /Imported reader/ }));
  await user.click(screen.getByRole('button', { name: 'Play' }));
  await screen.findByText('Reading aloud');
  await user.click(screen.getByRole('button', { name: /Voice: Imported reader/ }));
  const search = screen.getByRole('textbox', { name: 'Search voices' });
  await user.clear(search);
  await user.type(search, 'studio');
  await user.click(screen.getByRole('option', { name: /Studio narrator/ }));
  await user.click(screen.getByRole('button', { name: 'Play' }));
  await screen.findByText('Reading aloud');
  expect(calls.filter(({ method }) => method === 'POST').map(({ path }) => path)).toEqual([
    '/api/voices/' + imported.id + '/preview',
    '/api/voices/' + designed.id + '/preview',
  ]);
});

it('plays the selected voice, pauses, resumes, advances and finishes without touching the Library', async () => {
  const path = '/api/voices/' + GEORGE + '/preview';
  const { calls } = mockApi({ ...base, ['POST ' + path]: fakeAudio });
  const user = userEvent.setup();
  renderWithApp(<SimpleTtsPage />);
  const first = 'A'.repeat(389) + '.';
  const next = 'The next clip.';
  setText(first + ' ' + next);
  await user.click(await screen.findByRole('button', { name: DEFAULT_PICKER }));
  await user.click(screen.getByRole('option', { name: /George/ }));
  await user.click(screen.getByRole('button', { name: 'Play' }));
  await screen.findByText('Reading aloud');
  await user.click(screen.getByRole('button', { name: 'Pause' }));
  expect(screen.getByText('Paused')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Resume' }));
  await screen.findByText('Reading aloud');
  const audio = mediaElement();
  const ended = vi.spyOn(audio, 'ended', 'get').mockReturnValue(false);
  vi.mocked(HTMLMediaElement.prototype.play).mockImplementation(function (this: HTMLMediaElement) {
    if (this === audio) ended.mockReturnValue(false);
    return Promise.resolve();
  });
  // jsdom dispatches the event without updating the media element’s playback state.
  const finishClip = () =>
    act(() => {
      ended.mockReturnValue(true);
      audio.dispatchEvent(new Event('ended'));
    });
  finishClip();
  await screen.findByText('Reading aloud');
  finishClip();
  expect(await screen.findByRole('button', { name: 'Play again' })).toBeEnabled();
  expect(screen.getByText('Finished reading')).toBeVisible();
  expect(
    calls
      .filter((call) => call.method === 'POST')
      .map(({ path, body }) => [path, JSON.parse(String(body))]),
  ).toEqual([
    [path, { text: first, pace: 1 }],
    [path, { text: next, pace: 1 }],
  ]);
  expect(calls.some(({ path }) => path.startsWith('/api/documents'))).toBe(false);
  await user.click(screen.getByRole('button', { name: 'Stop' }));
  expect(screen.getByLabelText('Text to read')).toHaveValue(first + ' ' + next);
});

it('replaces the draft only after a file has been opened and lets its text be edited', async () => {
  let resolveFile: (text: { text: string }) => void = () => {};
  const unopened = new Promise<{ text: string }>((resolve) => {
    resolveFile = resolve;
  });
  const { calls } = mockApi({ ...base, 'POST /api/simple-tts/open': () => unopened });
  const user = userEvent.setup();
  renderWithApp(<SimpleTtsPage />);
  setText('Current draft');
  const field = screen.getByLabelText('Open file');
  fireEvent.change(field, { target: { files: [] } });
  const file = new File([PASSAGE], 'passage.txt', { type: 'text/plain' });
  Object.defineProperty(file, 'size', { value: 26 * 1024 * 1024 });
  await user.upload(field, file);
  expect(screen.getByText('Large file')).toBeVisible();
  expect(await screen.findByText('Opening file…')).toBeVisible();
  expect(screen.getByLabelText('Text to read')).toBeDisabled();
  expect(screen.getByLabelText('Text to read')).toHaveValue('Current draft');
  expect(screen.getByRole('button', { name: 'Play' })).toBeDisabled();
  resolveFile({ text: PASSAGE });
  expect(await screen.findByText(file.name)).toBeVisible();
  expect(screen.getByLabelText('Text to read')).toHaveValue(PASSAGE);
  expect(calls.find(({ path }) => path === '/api/simple-tts/open')?.query.get('filename')).toBe(
    file.name,
  );
  setText('Edited passage');
  expect(screen.getByLabelText('Text to read')).toHaveValue('Edited passage');
});

it('keeps the current draft on open failure and guides longer passages to the Library', async () => {
  const { calls } = mockApi({
    ...base,
    'POST /api/simple-tts/open': json({ error: { message: 'This PDF has no text layer.' } }, 422),
  });
  const user = userEvent.setup();
  renderWithApp(<SimpleTtsPage />);
  setText(PASSAGE);
  await user.upload(screen.getByLabelText('Open file'), new File(['scan'], 'scan.pdf'));
  expect(await screen.findByText('This PDF has no text layer.')).toBeVisible();
  expect(screen.getByLabelText('Text to read')).toHaveValue(PASSAGE);
  setText('📘'.repeat(6_001));
  expect(screen.getByText(/passages longer than 6,000/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Play' })).toBeDisabled();
  expect(calls.some(({ path }) => path.endsWith('/preview'))).toBe(false);
});

it('clears pending playback when the draft is changed, then retries a failed request', async () => {
  let shouldWait = true;
  const error = { error: { code: 'audio_failed', message: 'The local voice could not finish.' } };
  const preview = vi.fn((_url: URL, init: RequestInit) => {
    if (!shouldWait)
      return Response.json(error, {
        status: 503,
        headers: { 'X-Error-ID': 'TTS-0123456789abcdef' },
      });
    return new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('', 'AbortError')));
    });
  });
  mockApi({ ...base, 'POST /api/voices/': preview });
  const user = userEvent.setup();
  renderWithApp(<SimpleTtsPage />);
  setText(PASSAGE);
  await screen.findByRole('button', { name: DEFAULT_PICKER });
  await user.click(await screen.findByRole('button', { name: 'Play' }));
  expect(await screen.findByText('Preparing audio…')).toBeVisible();
  setText('Another passage.');
  expect(preview.mock.calls[0]?.[1].signal?.aborted).toBe(true);
  shouldWait = false;
  await user.click(screen.getByRole('button', { name: 'Play' }));
  expect(await screen.findByText(error.error.message)).toBeVisible();
  expect(screen.getByText('TTS-0123456789abcdef')).toBeVisible();
  preview.mockImplementation((_url, _init) => fakeAudio());
  await user.click(screen.getByRole('button', { name: 'Retry playback' }));
  expect(await screen.findByText('Reading aloud')).toBeVisible();
});

it('reports voice catalog failures and can retry when no voice is available yet', async () => {
  let failed = true;
  mockApi({
    ...base,
    'GET /api/voices': () => (failed ? json({}, 503) : []),
  });
  const user = userEvent.setup();
  renderWithApp(<SimpleTtsPage />);
  expect(await screen.findByText('Couldn’t load voices')).toBeVisible();
  failed = false;
  await user.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('link', { name: 'Open Engines & models' })).toBeVisible();
  expect(screen.getByLabelText('Voice')).toBeDisabled();
});

it('chooses the first ready voice when the default voice is unavailable', async () => {
  mockApi({
    ...base,
    'GET /api/voices': [
      voice({ available: false }),
      voice({ id: 'custom:first', name: 'My voice', category: 'custom', engineId: 'chatterbox' }),
    ],
  });
  renderWithApp(<SimpleTtsPage />);
  expect(await screen.findByRole('button', { name: /Voice: My voice/ })).toBeEnabled();
});

it('keeps only one reader speaking and can resume after the browser blocks autoplay', async () => {
  mockApi({
    ...base,
    'POST /api/voices/': fakeAudio,
    'GET /api/documents/': fakeAudio,
    'PUT /api/documents/': () => new Response(null, { status: 204 }),
  });
  vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(
    new DOMException('Play needs a gesture', 'NotAllowedError'),
  );
  const user = userEvent.setup();
  const simulate = vi.fn<(player: { controller: PlaybackController }) => void>();
  renderWithApp(
    <>
      <SimpleTtsPage />
      <PlayerSpy onPlayer={simulate} />
    </>,
  );
  const reader = simulate.mock.lastCall?.[0].controller;
  if (!reader) throw new Error('App reader unavailable');
  const doc = {
    id: 'test',
    title: 'Existing book',
    segmentCount: 1,
    sections: [],
    estimatedSeconds: 2,
  };
  await act(() => reader.load(doc, 0, true));
  setText(PASSAGE);
  await screen.findByRole('button', { name: DEFAULT_PICKER });
  await user.click(await screen.findByRole('button', { name: 'Play' }));
  expect(await screen.findByText('Audio is ready. Select Resume to start.')).toBeVisible();
  expect(reader.getState().status).toBe('paused');
  await user.click(screen.getByRole('button', { name: 'Resume' }));
  await screen.findByText('Reading aloud');
  await act(() => reader.play());
  await waitFor(() => expect(screen.getByRole('button', { name: 'Resume' })).toBeVisible());
  await user.click(screen.getByRole('button', { name: 'Preview voice' }));
  await screen.findByRole('button', { name: 'Stop preview' });
  expect(reader.getState().status).toBe('paused');
  await act(() => reader.play());
  await screen.findByRole('button', { name: 'Preview voice' });
});
