// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Tests for the player provider's integrations and the voice grouping helper.
 * Scope: Media Session metadata and lock-screen actions (including browsers that reject some
 *   actions), debounced reading-progress saves (success and failure), media failures that are not
 *   API errors, misuse outside the provider, and voice-group ordering.
 * Does NOT belong: Player controls (player.test.tsx) or the state machine (controller.test.ts).
 */
import { act, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DocumentDetail } from '@/api/types';
import ReaderPage from '@/features/reader/ReaderPage';
import {
  documentDetail,
  json,
  mockReaderApi,
  PlayerSpy,
  renderWithApp,
  voice,
} from '@/test/render';
import { PlayerBar } from './PlayerBar';
import { usePlayer } from './PlayerProvider';
import { groupVoices } from './VoicePicker';

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'mediaSession');
});

function renderReader(doc: DocumentDetail, withPlayer = false) {
  return renderWithApp(
    <>
      <ReaderPage />
      {withPlayer ? <PlayerBar /> : null}
    </>,
    { path: '/read/:documentId', route: `/read/${doc.id}` },
  );
}

function observeReading(doc: DocumentDetail) {
  const capture = vi.fn<(player: ReturnType<typeof usePlayer>) => void>();
  renderWithApp(
    <>
      <ReaderPage />
      <PlayerSpy onPlayer={capture} />
    </>,
    { path: '/read/:documentId', route: `/read/${doc.id}` },
  );
  return () => capture.mock.lastCall![0];
}

/** A Media Session stub; actions listed in `unsupported` throw, as some browsers do. */
function installMediaSession(unsupported: string[] = []) {
  const handlers = new Map<string, (() => void) | null>();
  const session = {
    metadata: null as null | Record<string, string>,
    playbackState: 'none',
    setActionHandler: vi.fn((action: string, handler: (() => void) | null) => {
      handlers.set(action, handler);
      if (unsupported.includes(action)) throw new TypeError(`${action} is not supported`);
    }),
  };
  Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: session });
  vi.stubGlobal(
    'MediaMetadata',
    class {
      constructor(init: Record<string, string>) {
        Object.assign(this, init);
      }
    },
  );
  const run = (action: string) => act(() => handlers.get(action)?.());
  return { session, handlers, run };
}

describe('Media Session', () => {
  it('shows the document on the lock screen and answers hardware media keys', async () => {
    const doc = documentDetail();
    mockReaderApi(doc);
    const { session, handlers, run } = installMediaSession(['nexttrack']);
    const { unmount } = renderReader(doc);
    await waitFor(() =>
      expect(session.metadata).toMatchObject({ title: 'The Lighthouse', artist: 'Chapter One' }),
    );
    expect(session.playbackState).toBe('paused');
    await run('play');
    await waitFor(() => expect(session.playbackState).toBe('playing'));
    await run('pause');
    await waitFor(() => expect(session.playbackState).toBe('paused'));
    await run('nexttrack');
    await waitFor(() => expect(session.metadata).toMatchObject({ artist: 'Chapter One' }));
    await run('previoustrack');
    unmount();
    expect(handlers.get('nexttrack')).toBeNull();
    expect(session.setActionHandler).toHaveBeenCalledWith('play', null);
  });

  it('keeps metadata through playback changes within a chapter and updates it across chapters', async () => {
    const doc = documentDetail();
    mockReaderApi(doc);
    const { session } = installMediaSession();
    const player = observeReading(doc);
    await waitFor(() => expect(session.metadata).toMatchObject({ artist: 'Chapter One' }));
    const firstChapter = session.metadata;

    await act(() => player().controller.play());
    expect(session.playbackState).toBe('playing');
    expect(session.metadata).toBe(firstChapter);
    await act(() => player().controller.next());
    expect(player().state.segmentIndex).toBe(1);
    expect(session.metadata).toBe(firstChapter);
    act(() => player().controller.pause());
    expect(session.playbackState).toBe('paused');
    expect(session.metadata).toBe(firstChapter);

    await act(() => player().controller.next());
    expect(session.metadata).not.toBe(firstChapter);
    expect(session.metadata).toMatchObject({ title: 'The Lighthouse', artist: 'Chapter Two' });
    await act(() => player().closeDocument());
    expect(session).toMatchObject({ metadata: null, playbackState: 'none' });
  });

  it('falls back to the app name when the position is outside any section', async () => {
    const doc = documentDetail({ sections: [], sectionCount: 0 });
    mockReaderApi(doc);
    const { session } = installMediaSession();
    renderReader(doc);
    await waitFor(() => expect(session.metadata).toMatchObject({ artist: 'TTSNative' }));
  });
});

describe('PlayerProvider', () => {
  it('saves the reading position after a short pause and refreshes the document', async () => {
    const doc = documentDetail();
    const { calls } = mockReaderApi(doc);
    renderReader(doc);
    await waitFor(() => expect(calls.some((call) => call.path.endsWith('/progress'))).toBe(true), {
      timeout: 2000,
    });
    await waitFor(() =>
      expect(calls.filter((call) => call.path === `/api/documents/${doc.id}`)).toHaveLength(2),
    );
  });

  it('ignores a failed progress save', async () => {
    const doc = documentDetail();
    const { calls } = mockReaderApi(doc, {
      'PUT /api/documents/': json({ error: { code: 'busy', message: 'Busy.' } }, 503),
    });
    renderReader(doc);
    await waitFor(() => expect(calls.some((call) => call.path.endsWith('/progress'))).toBe(true), {
      timeout: 2000,
    });
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('The Lighthouse');
  });

  it('serializes the last position after an earlier write and clears the player when it is saved', async () => {
    const doc = documentDetail();
    let finish!: (value: Response) => void;
    const earlier = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    const save = vi.fn().mockReturnValueOnce(earlier).mockReturnValue({});
    const progress = `/api/documents/${doc.id}/progress`;
    const { calls } = mockReaderApi(doc, { [`PUT ${progress}`]: save });
    const { session } = installMediaSession();
    const player = observeReading(doc);
    await waitFor(() => expect(save).toHaveBeenCalledOnce(), { timeout: 3000 });
    await act(() => player().controller.seek(2));
    let closing!: Promise<boolean>;
    act(() => {
      closing = player().closeDocument();
    });
    expect(save).toHaveBeenCalledOnce();
    expect(player().state.document?.id).toBe(doc.id);
    await act(async () => {
      finish(json({ error: { code: 'busy', message: 'Busy.' } }, 503));
      await expect(closing).resolves.toBe(true);
    });
    expect(
      calls.filter((call) => call.path === progress).map((call) => JSON.parse(String(call.body))),
    ).toEqual([
      { segmentIndex: 0, voiceId: 'kokoro:af_heart' },
      { segmentIndex: 2, voiceId: 'kokoro:af_heart' },
    ]);
    expect(player().state.document).toBeNull();
    expect(session).toMatchObject({ metadata: null, playbackState: 'none' });
    await expect(player().closeDocument()).resolves.toBe(false);
  });

  it('keeps the current book open after a failed save and does not close a different book', async () => {
    const doc = documentDetail();
    const save = vi
      .fn()
      .mockReturnValueOnce(json({ error: { code: 'busy', message: 'Busy.' } }, 503));
    mockReaderApi(doc, { [`PUT /api/documents/${doc.id}/progress`]: save });
    const player = observeReading(doc);
    await waitFor(() => expect(player().state.document?.id).toBe(doc.id));
    await act(async () => {
      await expect(player().closeDocument()).rejects.toThrow('Busy.');
    });
    const current = player().state.document!;
    expect(current.id).toBe(doc.id);
    const other = { ...current, id: 'd'.repeat(32), title: 'Another book' };
    save.mockImplementationOnce(async () => {
      await player().controller.load(other, 0, false);
      return {};
    });
    await act(async () => {
      await expect(player().closeDocument()).resolves.toBe(false);
    });
    expect(player().state.document?.id).toBe(other.id);
  });

  it('reports media failures that are not API errors in plain language', async () => {
    const doc = documentDetail();
    mockReaderApi(doc);
    const user = userEvent.setup();
    const { media } = renderReader(doc, true);
    media.play.mockRejectedValueOnce(new Error('The audio could not be decoded.'));
    const player = await screen.findByRole('region', { name: 'Audio player' });
    await user.click(within(player).getByRole('button', { name: 'Play' }));
    const alert = await within(player).findByRole('alert');
    expect(alert).toHaveTextContent('The audio could not be decoded.');
    expect(within(alert).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('must be used inside its provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderHook(() => usePlayer())).toThrow(/inside <PlayerProvider>/);
  });
});

describe('groupVoices', () => {
  it('lists your voices first, then English variants, then other languages', () => {
    const voices = [
      voice({ id: 'fr', language: 'French' }),
      voice({ id: 'de', language: 'German' }),
      voice({ id: 'us', language: 'English (US)' }),
      voice({ id: 'mine', category: 'custom', language: 'English' }),
      voice({ id: 'uk', language: 'English (UK)' }),
      voice({ id: 'es', language: 'Spanish' }),
    ];
    expect(groupVoices(voices, '').map(([group]) => group)).toEqual([
      'Your voices',
      'English (UK)',
      'English (US)',
      'French',
      'German',
      'Spanish',
    ]);
    expect(groupVoices(voices.toReversed(), '').map(([group]) => group)[0]).toBe('Your voices');
  });
});
