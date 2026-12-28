// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the reader's book-wide preset controls and section-specific reading settings.
 * Scope: Preset changes, navigation to actual dialogue and effects, late section data, and updates.
 * Does NOT belong: Server attribution and playback scheduling.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReadingPreset } from '@/api/types';
import { documentDetail, mockApi, mockReaderApi, renderWithApp, sectionText } from '@/test/render';
import ReaderPage from './ReaderPage';
import { ReadingExperience } from './ReadingExperience';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const DOC = 'b'.repeat(32);
const NOTE = 'Sound effects arrive with a later version of TTSNative.';
const ALL = ['narrator', 'characters', 'speakers', 'effects', 'music'];
/** The track and level saved on this device, as the player reads them. */
const savedTrack = () => JSON.parse(localStorage.getItem('ltts.music') ?? 'null') as unknown;

const report = (applied: string[] = [], available = false): ReadingPreset => ({
  presetId: 'alice-immersive',
  presetVersion: 1,
  workId: 'alice',
  title: 'Wonderland, in voices',
  summary: 'Alice and the Rabbit in their own voices.',
  narrator: { preferred: 'kokoro:af_heart', chosen: 'kokoro:alpha' },
  characters: [
    { id: 'alice', name: 'Alice', description: null, lines: 179,
      voice: { preferred: 'kokoro:bf_isabella', chosen: 'kokoro:alpha' } },
    { id: 'rabbit', name: 'White Rabbit', description: 'Late.', lines: 0,
      voice: { preferred: 'kokoro:am_puck', chosen: null } },
  ], // prettier-ignore
  speakersResolved: 8,
  speakersUnresolved: 0,
  effects: 5,
  effectsPlaced: applied.includes('effects') ? 4 : 0,
  music: { trackId: 'gymnopedie-1', volume: 10, note: 'Light piano.' },
  editionMatches: true,
  components: [
    { name: 'narrator', available: true, note: 'A voice.', applied: applied.includes('narrator') },
    {
      name: 'characters',
      available: true,
      note: 'Voices.',
      applied: applied.includes('characters'),
    },
    { name: 'speakers', available: true, note: 'Lines.', applied: applied.includes('speakers') },
    { name: 'effects', available, note: NOTE, applied: applied.includes('effects') },
    { name: 'music', available: true, note: 'Music.', applied: applied.includes('music') },
  ],
  appliedAt: applied.length ? '2026-10-21T00:00:00+00:00' : null,
  appliedVersion: applied.length ? 1 : null,
});

const voices = [
  { id: 'kokoro:alpha', engineId: 'kokoro', name: 'Alpha', language: 'English (US)',
    languageCode: 'en-us', gender: 'female', category: 'built-in', description: '', available: true },
]; // prettier-ignore

const failure = (code: string) =>
  new Response(JSON.stringify({ error: { code, message: 'Try again.' } }), {
    status: 409,
    headers: { 'content-type': 'application/json' },
  });

const book = documentDetail({ id: DOC });
const root = 'GET /api/documents/' + DOC;
const chooserApi = (routes: Record<string, unknown>) =>
  mockApi({
    [root + '/sections/0']: sectionText(book, 0),
    [root + '/sections/0/characters']: [],
    [root + '/sound-effects']: { effects: [], analyses: [] },
    [root + '/media']: [],
    ...routes,
  });

function renderChooser(bundledWorkId: string | null = 'alice') {
  const onChanged = vi.fn();
  const onVoice = vi.fn();
  const view = renderWithApp(
    <ReadingExperience
      documentId={DOC}
      bundledWorkId={bundledWorkId}
      section={book.sections[0]!}
      originalPage={undefined}
      playerHasDocument={false}
      narratorId=""
      dialogueVoiceId={null}
      styled={new Map()}
      skipped={new Set()}
      onJump={vi.fn()}
      onChanged={onChanged}
      onVoice={onVoice}
    />,
    { path: '/read/:documentId', route: `/read/${DOC}` },
  );
  return { user: userEvent.setup(), onChanged, onVoice, ...view };
}

async function region() {
  const element = await screen.findByRole('region', { name: 'Reading experience' });
  await userEvent.setup().click(within(element).getByText('Reading settings', { exact: true }));
  return element;
}

describe('Reading experience', () => {
  it('opens section settings without requesting an ordinary document preset', async () => {
    const { calls } = chooserApi({});
    renderChooser(null);
    const settings = await region();
    expect(
      within(settings).getByRole('heading', { name: 'This section · Chapter One' }),
    ).toBeVisible();
    expect(within(settings).queryByRole('radio')).not.toBeInTheDocument();
    expect(calls.filter((call) => call.path.endsWith('/preset'))).toHaveLength(0);
  });

  it('shows a bare preset plainly, applies everything for immersive, and takes one choice at a time', async () => {
    const bare = {
      ...report([], true),
      narrator: null,
      music: null,
      effects: 0,
      characters: [],
      editionMatches: false,
    };
    let release: (() => void) | undefined;
    const { calls } = chooserApi({
      'GET /api/documents/': bare, // and no voices answer yet
      'POST /api/documents/': () =>
        new Promise((resolve) => {
          release = () => resolve(report(ALL, true));
        }),
    });
    const { user, onChanged } = renderChooser();
    const chooser = await region();
    expect(within(chooser).queryByText('Suggested reading voice')).not.toBeInTheDocument();
    expect(within(chooser).getByText(/different edition/)).toBeInTheDocument();
    expect(within(chooser).queryByText(/is recommended/)).not.toBeInTheDocument();
    expect(within(chooser).queryByText(/Sounds panel/)).not.toBeInTheDocument();
    expect(within(chooser).queryByRole('list')).not.toBeInTheDocument();
    await user.click(within(chooser).getByRole('radio', { name: /Standard/ }));
    expect(calls.filter((call) => call.method !== 'GET')).toHaveLength(0);
    await user.click(within(chooser).getByRole('radio', { name: /Immersive/ }));
    expect(within(chooser).getByRole('radio', { name: /Immersive/ })).toBeChecked();
    expect(within(chooser).getByRole('status', { name: 'Reading mode' })).toHaveTextContent(
      'Preparing Immersive…',
    );
    expect(within(chooser).getByRole('radio', { name: /Multi-voice/ })).toBeDisabled();
    await user.click(within(chooser).getByRole('radio', { name: /Multi-voice/ })); // while the first is pending
    expect(calls.filter((call) => call.method === 'POST')).toHaveLength(1);
    expect(calls.find((call) => call.method === 'POST')?.body).toBe(
      '{"components":["narrator","characters","speakers","effects","music"]}',
    );
    release?.();
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(within(chooser).getByRole('radio', { name: /Immersive/ })).toBeChecked();
  });

  it('describes the preset, offers the suggested voice and applies the voices', async () => {
    const { calls } = chooserApi({
      'GET /api/voices': voices,
      'GET /api/documents/': report(),
      'POST /api/documents/': report(['narrator', 'characters', 'speakers']),
    });
    const { user, onChanged, onVoice } = renderChooser();
    const chooser = await region();
    expect(within(chooser).getByRole('heading', { name: 'Wonderland, in voices' })).toBeVisible();
    expect(within(chooser).getByRole('radio', { name: /Standard/ })).toBeChecked();
    expect(within(chooser).queryByRole('radio', { name: /Immersive/ })).not.toBeInTheDocument();
    expect(within(chooser).getByText(NOTE)).toBeInTheDocument();
    expect(
      within(chooser).getByText('Gymnopédie No. 1 is recommended at 10%.'),
    ).toBeInTheDocument();
    expect(
      within(chooser).getByText(
        'Light piano. Use the audio mixer to turn background music on or off.',
      ),
    ).toBeInTheDocument();
    expect(within(chooser).getByText('Entire book')).toBeVisible();
    await user.click(within(chooser).getByRole('button', { name: 'Use this voice' }));
    expect(onVoice).toHaveBeenCalledWith('kokoro:alpha');
    const audio = vi.fn();
    vi.stubGlobal('AudioContext', audio);
    await user.click(within(chooser).getByRole('button', { name: 'Use this track' }));
    expect(savedTrack()).toEqual({ trackId: 'gymnopedie-1', volume: 10 });
    expect(within(chooser).getByText('Chosen in the player.')).toBeInTheDocument();
    expect(within(chooser).queryByRole('button', { name: 'Use this track' })).toBeNull();
    expect(audio).not.toHaveBeenCalled(); // chosen, not started
    await user.click(within(chooser).getByRole('radio', { name: /Multi-voice/ }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(calls.find((call) => call.method === 'POST')?.body).toBe(
      '{"components":["narrator","characters","speakers"]}',
    );
    expect(within(chooser).getByRole('radio', { name: /Multi-voice/ })).toBeChecked();
  });

  it('offers immersive once everything is available, and returns to standard after an error', async () => {
    let attempts = 0;
    const { calls } = chooserApi({
      'GET /api/voices': [],
      'GET /api/documents/': {
        ...report(ALL, true),
        narrator: { preferred: 'kokoro:af_heart', chosen: null },
      },
      'DELETE /api/documents/': () =>
        attempts++ === 0 ? failure('busy') : new Response(null, { status: 204 }),
    });
    const { user, onChanged } = renderChooser();
    const chooser = await region();
    expect(within(chooser).getByRole('radio', { name: /Immersive/ })).toBeChecked();
    expect(within(chooser).getByText('not installed here')).toBeVisible();
    expect(
      within(chooser).queryByRole('button', { name: 'Use this voice' }),
    ).not.toBeInTheDocument();
    await user.click(within(chooser).getByRole('radio', { name: /Standard/ }));
    expect(await within(chooser).findByText('Try again.')).toBeVisible();
    expect(onChanged).not.toHaveBeenCalled();
    await user.click(within(chooser).getByRole('radio', { name: /Standard/ }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(2);
  });

  it('chooses the recommended track for this device with Immersive, without turning music on', async () => {
    const audio = vi.fn();
    vi.stubGlobal('AudioContext', audio);
    chooserApi({
      'GET /api/voices': [],
      'GET /api/documents/': report([], true),
      'POST /api/documents/': report(ALL, true),
    });
    const { user, onChanged } = renderChooser();
    const chooser = await region();
    expect(within(chooser).getByRole('button', { name: 'Use this track' })).toBeVisible();
    await user.click(within(chooser).getByRole('radio', { name: /Immersive/ }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(savedTrack()).toEqual({ trackId: 'gymnopedie-1', volume: 10 });
    expect(within(chooser).getByText('Chosen in the player.')).toBeInTheDocument();
    expect(audio).not.toHaveBeenCalled();
  });

  it('says when the recommended track is not in this version, and never chooses it', async () => {
    const elevator = { trackId: 'elevator', volume: 10, note: null };
    chooserApi({
      'GET /api/voices': [],
      'GET /api/documents/': { ...report([], true), music: elevator },
      'POST /api/documents/': { ...report(ALL, true), music: elevator },
    });
    const { user, onChanged } = renderChooser();
    const chooser = await region();
    expect(
      within(chooser).getByText("The recommended track isn't in this version's music library."),
    ).toBeInTheDocument();
    expect(
      within(chooser).getByText('Use the audio mixer to turn background music on or off.'),
    ).toBeInTheDocument();
    expect(within(chooser).queryByRole('button', { name: 'Use this track' })).toBeNull();
    await user.click(within(chooser).getByRole('radio', { name: /Immersive/ }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(savedTrack()).toBeNull();
  });
});

describe('Section reading settings', () => {
  it('switches casts and configured audio with the viewed section and jumps to text', async () => {
    const first = '/sections/0/characters';
    const second = '/sections/1/characters';
    const firstCast = [{ name: 'Alice', voiceId: 'kokoro:alpha', indexes: [1] }];
    const localTrack = {
      id: 'custom',
      kind: 'music',
      name: 'Harbour at dusk',
      volume: 30,
      available: true,
    };
    let releaseCast: ((result: unknown) => void) | undefined;
    const lateCast = new Promise((resolve) => {
      releaseCast = resolve;
    });
    const { calls } = mockReaderApi(book, {
      'GET /api/voices': voices,
      [root + first]: firstCast,
      [root + second]: () => lateCast,
      [root + '/media']: [{ sectionIndex: 1, media: localTrack }],
      [root + '/sound-effects']: {
        effects: [
          {
            id: 'knock',
            soundId: 'door-knock',
            segmentIndex: 1,
            status: 'accepted',
            enabled: true,
          },
          {
            id: 'rain',
            soundId: 'rain-light',
            segmentIndex: 3,
            status: 'accepted',
            enabled: false,
          },
          {
            id: 'suggestion',
            soundId: 'thud',
            segmentIndex: 3,
            status: 'suggested',
            enabled: true,
          },
        ],
        analyses: [],
      },
    });
    const user = userEvent.setup();
    const { container } = renderWithApp(<ReaderPage />, {
      path: '/read/:documentId',
      route: '/read/' + DOC,
    });
    const reader = await screen.findByRole('heading', { level: 1, name: book.title });
    expect(reader).toBeVisible();
    expect(calls.some(({ path }) => path.endsWith(first))).toBe(false);
    const settings = within(await region());
    const alice = await settings.findByRole('button', {
      name: 'Alice · 1 line · Alpha · English (US)',
    });
    await user.click(alice);
    const dialogue = within(settings.getByRole('list', { name: 'Alice dialogue' }));
    expect(dialogue.queryByText(/Original page/)).not.toBeInTheDocument();
    await user.click(dialogue.getByRole('button', { name: /Sentence 2/ }));
    const destination = container.querySelector('[data-index="1"]');
    expect(destination).toHaveAttribute('data-destination', 'true');
    expect(destination).toHaveFocus();
    expect(settings.getByText(/A knock at the door · Enabled/)).toBeVisible();
    expect(settings.queryByText(/Light rain/)).not.toBeInTheDocument();
    expect(settings.getByText(/Device choice/)).toBeVisible();

    const nav = within(screen.getByRole('navigation', { name: 'Section navigation' }));
    await user.click(nav.getByRole('button', { name: 'Chapter Two' }));
    expect(settings.getByRole('heading', { name: 'This section · Chapter Two' })).toBeVisible();
    expect(settings.getByText('Loading section dialogue…')).toBeVisible();
    expect(settings.queryByRole('button', { name: /Alice/ })).not.toBeInTheDocument();
    expect(
      await settings.findByText(/Harbour at dusk · Off.*Section assignment at 30%/),
    ).toBeVisible();
    expect(settings.queryByText(/A knock at the door/)).not.toBeInTheDocument();
    expect(settings.queryByText(/A heavy thud/)).not.toBeInTheDocument();
    await act(async () => releaseCast?.([{ name: 'Rabbit', voiceId: null, indexes: [3] }]));
    expect(
      await settings.findByRole('button', { name: 'Rabbit · 1 line · Reading voice' }),
    ).toBeVisible();
    await user.click(settings.getByRole('button', { name: /Light rain · Disabled · Sentence 2/ }));
    expect(container.querySelector('[data-index="3"]')).toHaveAttribute('data-destination', 'true');
    await user.click(nav.getByRole('button', { name: 'Chapter One' }));
    expect(await settings.findByRole('button', { name: /Alice/ })).toBeVisible();
    expect(calls.filter(({ path }) => path.endsWith(first))).toHaveLength(1);
  });

  it('refreshes effects and dialogue when their caches are invalidated and uses a known original page', async () => {
    const singlePage = documentDetail({
      ...book,
      fileType: 'pdf',
      pageCount: 1,
      sectionCount: 1,
      segmentCount: 2,
      sections: [{ ...book.sections[0]!, title: 'Page 5', page: 5 }],
    });
    let cast = [{ name: 'Alice', voiceId: null, indexes: [1] }];
    let effects = [
      { id: 'rain', soundId: 'rain-light', segmentIndex: 1, status: 'accepted', enabled: true },
    ];
    let content = sectionText(singlePage, 0);
    mockReaderApi(singlePage, {
      [root + '/sections/0/characters']: () => cast,
      [root + '/sections/0']: () => content,
      [root + '/sound-effects']: () => ({ effects, analyses: [] }),
      [root + '/media']: [],
    });
    const { queryClient } = renderWithApp(<ReaderPage />, {
      path: '/read/:documentId',
      route: '/read/' + DOC,
    });
    const settings = within(await region());
    await userEvent.setup().click(await settings.findByRole('button', { name: /Alice/ }));
    expect(
      within(settings.getByRole('list', { name: 'Alice dialogue' })).getByText(
        'Sentence 2 · Original page 5',
      ),
    ).toBeVisible();
    expect(await settings.findByText(/Light rain · Enabled/)).toBeVisible();
    cast = [{ name: 'Rabbit', voiceId: null, indexes: [1] }];
    effects = [{ ...effects[0]!, enabled: false }];
    content = {
      ...content,
      segments: [content.segments[0]!, { ...content.segments[1]!, text: 'Edited dialogue.' }],
    };
    await act(() => queryClient.invalidateQueries({ queryKey: ['documents', DOC] }));
    await userEvent.setup().click(await settings.findByRole('button', { name: /Rabbit/ }));
    expect(
      within(settings.getByRole('list', { name: 'Rabbit dialogue' })).getByText('Edited dialogue.'),
    ).toBeVisible();
    expect(settings.queryByRole('button', { name: /Alice/ })).not.toBeInTheDocument();
    expect(settings.getByText(/Light rain · Disabled/)).toBeVisible();
  });
});
