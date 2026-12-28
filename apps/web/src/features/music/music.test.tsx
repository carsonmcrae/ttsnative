// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Tests for the background-music channel of the audio mixer, in the real player and reader.
 * Scope: Off by default; turning it on and off without touching the narration; following pause and
 *   resume; the separate music volume; the library (categories, preview, choosing a track, credits);
 *   tracks that fail to load and browsers without Web Audio; the choice remembered while "on" is
 *   not; and no control when the build has no tracks. Web Audio is a fake (test/audio.ts).
 * Does NOT belong: Engine or session rules in isolation (engine.test.ts, session.test.ts).
 */
import { act, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlayerBar } from '@/features/player/PlayerBar';
import ReaderPage from '@/features/reader/ReaderPage';
import type { FakeGain } from '@/test/audio';
import { openMixer, stubAudioContexts } from '@/test/audio';
import { documentDetail, json, mockReaderApi, renderWithApp } from '@/test/render';
import type * as LibraryModule from './library';
import type { MusicTrack } from './library';
import { useMusic } from './MusicProvider';

const tracks = vi.hoisted(() => [] as MusicTrack[]);
vi.mock('./library', async (importOriginal) => ({
  ...(await importOriginal<typeof LibraryModule>()),
  TRACKS: tracks,
}));

const track = (
  id: string,
  title: string,
  category: MusicTrack['category'],
  durationSeconds: number,
): MusicTrack => ({
  id,
  title,
  creator: 'A. Composer',
  category,
  durationSeconds,
  bytes: 1000,
  edgeFrames: 960,
  chunks: [{ file: `${id}/01.webm`, frames: 7_200_000, bytes: 1000, sha256: 'unchecked' }],
  licence: { name: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
  attribution: null,
});

const contexts = stubAudioContexts();

beforeEach(() => {
  tracks.splice(
    0,
    tracks.length,
    track('harbour', 'Harbour Lights', 'ambient', 150),
    track('forest', 'Forest Rain', 'nature', 120),
    track('study', 'Quiet Study', 'focus', 95),
  );
});

afterEach(() => {
  localStorage.clear();
});

const doc = documentDetail();
const READER_WITH_PLAYER = (
  <>
    <ReaderPage />
    <PlayerBar />
  </>
);

/** The reader's API, with music files that load (or answer `status`, or never answer). */
const music = (status: number | 'pending' = 200) =>
  mockReaderApi(doc, {
    'GET /music/': () => {
      if (status === 'pending') return new Promise<Response>(() => undefined);
      return status === 200 ? new Response(new Uint8Array([1, 2, 3])) : json({}, status);
    },
  });

async function openReader() {
  const user = userEvent.setup();
  const view = renderWithApp(READER_WITH_PLAYER, {
    path: '/read/:documentId',
    route: `/read/${doc.id}`,
  });
  const player = await screen.findByRole('region', { name: 'Audio player' });
  const press = (name: string) => user.click(within(player).getByRole('button', { name }));
  const openMusic = () => openMixer(user, player);
  /** Opens the music panel and flips the switch; returns the panel. */
  const toggleMusic = async () => {
    const panel = await openMusic();
    await user.click(within(panel).getByRole('switch', { name: 'Background music' }));
    return panel;
  };
  const openLibrary = async () => {
    await user.click(within(await openMusic()).getByRole('button', { name: 'Browse' }));
    return screen.findByRole('dialog', { name: 'Music library' });
  };
  /** Tracks heard: the chunks playing, grouped by the track fade their join gains feed. */
  const playing = () =>
    new Set(
      contexts.flatMap((context) =>
        context.playing.flatMap((source) =>
          [...source.outputs].flatMap((join) => [...(join as FakeGain).outputs]),
        ),
      ),
    );
  const waitForPlaying = (count: number) => waitFor(() => expect(playing().size).toBe(count));
  return { ...view, user, player, press, openMusic, toggleMusic, openLibrary, waitForPlaying };
}

describe('Background music in the audio mixer', () => {
  it('shows the assigned track and opens its document in host Storage settings', async () => {
    mockReaderApi(doc, {
      [`GET /api/documents/${doc.id}/media`]: [
        {
          sectionIndex: null,
          media: {
            id: '1'.repeat(32),
            revision: 'a'.repeat(64),
            name: 'Window rain',
            kind: 'music',
            volume: 50,
            fadeMs: 100,
            loop: true,
            tags: [],
            available: true,
            durationSeconds: 2,
            sizeBytes: 32044,
          },
        },
      ],
    });
    const { user, openMusic, router } = await openReader();
    const panel = await openMusic();
    expect(await within(panel).findByText('Window rain')).toBeVisible();
    expect(within(panel).getByText('Assigned imported music')).toBeVisible();
    const link = within(panel).getByRole('link', { name: 'Manage imported music and effects' });
    await user.click(link);
    expect(router.state.location).toMatchObject({
      pathname: '/settings',
      search: `?document=${doc.id}`,
      hash: '#music-effects',
    });
    expect(screen.queryByRole('dialog', { name: 'Audio mixer' })).toBeNull();
  });

  it('keeps import management on the host when opening the mixer from a remote reader', async () => {
    vi.stubGlobal('location', { ...globalThis.location, hostname: '192.168.1.10' });
    music();
    const panel = await (await openReader()).openMusic();
    expect(within(panel).getByRole('switch', { name: 'Background music' })).toBeVisible();
    expect(
      within(panel).queryByRole('link', { name: 'Manage imported music and effects' }),
    ).toBeNull();
  });

  it('is off until turned on, and never interrupts the narration', async () => {
    music();
    const { user, player, press, openMusic, waitForPlaying, media } = await openReader();
    await press('Play');
    await within(player).findByRole('button', { name: 'Pause' });
    const panel = await openMusic();
    const toggle = within(panel).getByRole('switch', { name: 'Background music' });
    expect(toggle).not.toBeChecked();
    expect(toggle).toHaveAccessibleDescription(/This device remembers the switch across books/);
    expect(contexts).toHaveLength(0);
    const narration = { play: media.play.mock.calls.length, pause: media.pause.mock.calls.length };

    await user.click(toggle);
    await waitForPlaying(1);
    expect(within(panel).getByText('Playing under the narration.')).toBeInTheDocument();
    const highlighted = { name: 'Audio mixer. Background music on: Harbour Lights' };
    expect(within(player).getAllByRole('button', highlighted)).toHaveLength(2);
    await user.click(toggle);
    await waitForPlaying(0);
    expect(media.play.mock.calls.length).toBe(narration.play);
    expect(media.pause.mock.calls.length).toBe(narration.pause);
    expect(within(player).getByRole('button', { name: 'Pause' })).toBeInTheDocument();
  });

  it('waits for the narration, then pauses and resumes with it', async () => {
    music();
    const { user, press, toggleMusic, waitForPlaying } = await openReader();
    await toggleMusic();
    expect(screen.getByText('Starts when the narration plays.')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitForPlaying(0);
    await press('Play');
    await waitForPlaying(1);
    await press('Pause');
    await waitForPlaying(0);
    await press('Play');
    await waitForPlaying(1);
    expect(contexts).toHaveLength(1);
  });

  it('has its own volume, saved on this device and never sent to the narration', async () => {
    const { calls } = music();
    const { user, openMusic } = await openReader();
    const panel = await openMusic();
    const slider = within(panel).getByRole('slider', { name: 'Music volume' });
    expect(slider).toHaveAttribute('aria-valuetext', '10%');
    act(() => slider.focus());
    await user.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}');
    expect(slider).toHaveAttribute('aria-valuenow', '13');
    expect(within(panel).getByText('13%')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('ltts.music') ?? '{}')).toMatchObject({ volume: 13 });
    const preferenceSaves = calls.filter((call) => call.path === '/api/preferences');
    expect(preferenceSaves.every((call) => call.method === 'GET')).toBe(true);
  });

  it('browses by category, previews and chooses a track without turning music on', async () => {
    music();
    const { user, player, openMusic, openLibrary, waitForPlaying } = await openReader();
    const library = await openLibrary();
    const button = (name: string) => within(library).getByRole('button', { name });
    const category = () => within(library).getByRole('combobox', { name: 'Category' });
    expect(within(library).getByRole('radio', { name: /Harbour Lights/ })).toBeChecked();
    expect(within(library).queryByRole('combobox', { name: 'Category' })).toBeNull();
    await user.click(button('Filters & sort'));
    await user.selectOptions(category(), 'nature');
    expect(within(library).queryByText('Harbour Lights')).not.toBeInTheDocument();
    await user.click(button('Filters & sort, 1 active'));
    expect(within(library).queryByRole('combobox', { name: 'Category' })).toBeNull();
    expect(within(library).getByRole('status')).toHaveTextContent('1 track');
    await user.click(button('Filters & sort, 1 active'));
    expect(category()).toHaveValue('nature');
    await user.selectOptions(category(), 'all');

    await user.click(button('Preview Forest Rain'));
    await waitForPlaying(1);
    await user.click(button('Stop the preview of Forest Rain'));
    await waitForPlaying(0);
    await user.click(button('Preview Forest Rain'));
    await waitForPlaying(1);
    await user.click(within(library).getByRole('radio', { name: /Quiet Study/ }));
    expect(JSON.parse(localStorage.getItem('ltts.music') ?? '{}')).toMatchObject({
      trackId: 'study',
    });
    expect(within(library).getByRole('link', { name: 'Credits and licences' })).toHaveAttribute(
      'href',
      '/music/CREDITS.md',
    );
    await user.keyboard('{Escape}');
    await waitForPlaying(0);
    const [mixer] = within(player).getAllByRole('button', { name: 'Audio mixer' });
    await waitFor(() => expect(mixer).toHaveFocus());
    const panel = await openMusic();
    expect(within(panel).getByRole('switch', { name: 'Background music' })).not.toBeChecked();
    expect(within(panel).getByText('Quiet Study')).toBeInTheDocument();
  });

  it('finds track details, changes sort order, and stops preview only when hiding its track', async () => {
    music();
    const { user, openLibrary, waitForPlaying } = await openReader();
    const library = within(await openLibrary());
    const search = library.getByRole('searchbox', { name: 'Search music' });
    const filters = library.getByRole('button', { name: 'Filters & sort' });
    await user.tab();
    expect(search).toHaveFocus();
    await user.tab();
    expect(filters).toHaveFocus();
    await user.keyboard('{Enter}');
    const order = library.getByRole('combobox', { name: 'Sort by' });
    const names = () =>
      library.getAllByRole('radio').map((radio) => radio.getAttribute('aria-label'));
    await user.selectOptions(order, 'title');
    expect(names()).toEqual(['Forest Rain', 'Harbour Lights', 'Quiet Study']);
    await user.selectOptions(order, 'shortest');
    expect(names()).toEqual(['Quiet Study', 'Forest Rain', 'Harbour Lights']);
    await user.selectOptions(order, 'longest');
    expect(names()).toEqual(['Harbour Lights', 'Forest Rain', 'Quiet Study']);

    await user.click(library.getByRole('button', { name: 'Preview Forest Rain' }));
    await waitForPlaying(1);
    await user.type(search, 'RAIN COMPOSER NATURE CC0');
    expect(names()).toEqual(['Forest Rain']);
    expect(library.getByRole('radio', { name: 'Forest Rain' })).toHaveAccessibleDescription(
      /A\. Composer.*Nature.*CC0.*2:00/,
    );
    expect(library.getByRole('button', { name: 'Stop the preview of Forest Rain' })).toBeVisible();
    await user.selectOptions(library.getByRole('combobox', { name: 'Category' }), 'focus');
    await waitForPlaying(0);
    expect(library.getByText('No matching tracks')).toBeVisible();
    expect(filters).toHaveAccessibleName('Filters & sort, 2 active');
    await user.click(library.getByRole('button', { name: 'Clear search and filters' }));
    expect(search).toHaveValue('');
    expect(order).toHaveValue('catalog');
    expect(filters).toHaveAccessibleName('Filters & sort');
    expect(library.getByRole('button', { name: 'Preview Forest Rain' })).toBeVisible();
  });

  it('explains a track that cannot be loaded, and the narration carries on', async () => {
    music(404);
    const { player, press, toggleMusic } = await openReader();
    await press('Play');
    const panel = await toggleMusic();
    expect(await within(panel).findByRole('alert')).toHaveTextContent(
      'Couldn’t play “Harbour Lights”. The narration carries on.',
    );
    expect(within(panel).getByRole('switch', { name: 'Background music' })).not.toBeChecked();
    expect(within(panel).getByText(/Music is off. Turn it on to retry/)).toBeVisible();
    expect(localStorage.getItem('ltts.musicEnabled')).toBeNull();
    expect(within(player).getByRole('button', { name: 'Pause' })).toBeInTheDocument();
  });

  it('shows a track loading on its preview button, and a failed preview next to its track', async () => {
    music('pending');
    const first = await openReader();
    let library = await first.openLibrary();
    await first.user.click(within(library).getByRole('button', { name: 'Preview Forest Rain' }));
    expect(
      within(library).getByRole('button', { name: 'Stop the preview of Forest Rain' }),
    ).toHaveAttribute('aria-busy', 'true');
    first.unmount();

    music(404);
    const second = await openReader();
    library = await second.openLibrary();
    await second.user.click(within(library).getByRole('button', { name: 'Preview Quiet Study' }));
    expect(await within(library).findByRole('alert')).toHaveTextContent(
      'Couldn’t play “Quiet Study”.',
    );
    const report = within(library).getByRole<HTMLAnchorElement>('link', {
      name: 'Report on GitHub',
    });
    const diagnostics = new URL(report.href).searchParams.get('diagnostics');
    expect(diagnostics).toContain('music_playback_failed');
    expect(diagnostics).not.toContain('Quiet Study');
  });

  it('retains permission after autoplay is blocked and retries from the next Play gesture', async () => {
    localStorage.setItem('ltts.musicEnabled', 'true');
    const allowed = AudioContext;
    vi.stubGlobal(
      'AudioContext',
      class {
        constructor() {
          throw new DOMException('Gesture needed', 'NotAllowedError');
        }
      },
    );
    music();
    const { user, press, openMusic, waitForPlaying } = await openReader();
    await press('Play');
    const panel = await openMusic();
    expect(within(panel).getByRole('switch', { name: 'Background music' })).toBeChecked();
    expect(within(panel).getByRole('alert')).toHaveTextContent(/Pause and press Play to retry/);
    expect(localStorage.getItem('ltts.musicEnabled')).toBe('true');
    await user.keyboard('{Escape}');
    vi.stubGlobal('AudioContext', allowed);
    await press('Pause');
    await press('Play');
    await waitForPlaying(1);
  });

  it('says so in a browser without Web Audio', async () => {
    vi.stubGlobal('AudioContext', undefined);
    music();
    const { press, toggleMusic } = await openReader();
    await press('Play');
    const panel = await toggleMusic();
    expect(await within(panel).findByRole('alert')).toHaveTextContent(
      'Background music isn’t available in this browser.',
    );
  });

  it('restores the switch, track and volume but starts audio only when the listener plays', async () => {
    localStorage.setItem('ltts.music', JSON.stringify({ trackId: 'forest', volume: 30 }));
    music();
    const first = await openReader();
    await first.toggleMusic();
    first.unmount();
    const next = await openReader();
    const panel = await next.openMusic();
    expect(within(panel).getByRole('switch', { name: 'Background music' })).toBeChecked();
    expect(within(panel).getByText('Forest Rain')).toBeInTheDocument();
    expect(within(panel).getByRole('slider', { name: 'Music volume' })).toHaveAttribute(
      'aria-valuenow',
      '30',
    );
    expect(contexts).toHaveLength(0);
    await next.user.keyboard('{Escape}');
    await next.press('Play');
    await next.waitForPlaying(1);
    await next.press('Pause');
    const context = contexts[0]!;
    context.state = 'suspended';
    next.media.play.mockClear();
    await next.press('Play');
    expect(context.resume).toHaveBeenCalledBefore(next.media.play);
    await next.waitForPlaying(1);
    await next.toggleMusic();
    next.unmount();
    const off = await openReader();
    await off.press('Play');
    const mixer = await off.openMusic();
    expect(within(mixer).getByRole('switch', { name: 'Background music' })).not.toBeChecked();
    expect(contexts).toHaveLength(1);
  });

  it('warns about blocked storage and still applies the switch in memory', async () => {
    music();
    const { user, toggleMusic, press, waitForPlaying } = await openReader();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    const panel = await toggleMusic();
    const toggle = within(panel).getByRole('switch', { name: 'Background music' });
    expect(toggle).toBeChecked();
    expect(toggle).toHaveAccessibleDescription(/Couldn’t save this change/);
    await user.keyboard('{Escape}');
    await press('Play');
    await waitForPlaying(1);
    expect(localStorage.getItem('ltts.musicEnabled')).toBeNull();
  });

  it('offers no music channel when the build has no tracks', async () => {
    tracks.length = 0;
    music();
    const panel = await (await openReader()).openMusic();
    expect(within(panel).getByRole('slider', { name: 'Narration volume' })).toBeInTheDocument();
    expect(within(panel).queryByRole('switch', { name: 'Background music' })).toBeNull();
  });

  it('must be used inside the player', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderHook(() => useMusic())).toThrow(
      'useMusic must be used inside <MusicProvider>',
    );
  });
});

describe('Narration in the audio mixer', () => {
  it('starts at full volume and changes only the narration, saved on this device', async () => {
    music();
    const { user, media, toggleMusic, press } = await openReader();
    await press('Play');
    const panel = await toggleMusic();
    // One track: the chunk playing and the one after it.
    await waitFor(() => expect(contexts[0]?.playing).toHaveLength(2));
    const narration = within(panel).getByRole('slider', { name: 'Narration volume' });
    expect(narration).toHaveAttribute('aria-valuetext', '100%');
    const masterBefore = contexts[0]?.gains[0]?.gain.events.length;
    act(() => narration.focus());
    await user.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}');
    expect(media).toMatchObject({ volume: 0.95 });
    expect(localStorage.getItem('ltts.narrationVolume')).toBe('95');
    expect(contexts[0]?.gains[0]?.gain.events.length).toBe(masterBefore); // music untouched
    const musicSlider = within(panel).getByRole('slider', { name: 'Music volume' });
    act(() => musicSlider.focus());
    await user.keyboard('{ArrowRight}');
    expect(media).toMatchObject({ volume: 0.95 }); // and the music slider leaves the narration alone
  });

  it('applies the level saved on this device when the app starts', async () => {
    localStorage.setItem('ltts.narrationVolume', '40');
    music();
    const { media, openMusic } = await openReader();
    expect(media).toMatchObject({ volume: 0.4 });
    const panel = await openMusic();
    expect(within(panel).getByRole('slider', { name: 'Narration volume' })).toHaveAttribute(
      'aria-valuenow',
      '40',
    );
  });

  it('explains when the device sets the narration level itself', async () => {
    vi.stubGlobal(
      'Audio',
      class {
        get volume() {
          return 1;
        }
        set volume(_level: number) {
          // iPhone: the page can't change an audio element's volume.
        }
      },
    );
    music();
    const panel = await (await openReader()).openMusic();
    const narration = within(panel).getByRole('slider', { name: 'Narration volume' });
    expect(narration).toHaveAttribute('data-disabled');
    expect(
      within(panel).getByText(/sets the narration level with its own volume buttons/),
    ).toBeInTheDocument();
  });
});
