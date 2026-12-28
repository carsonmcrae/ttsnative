// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the real controller and mixer switches with synthetic audio devices.
 * Scope: Check gain, section precedence, cleanup and error handling.
 * Does NOT belong: Decoding actual files on a physical device.
 */
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { ImportedMedia } from './queries';
import { usePlayer } from '@/features/player/PlayerProvider';
import { useMusic } from '@/features/music/MusicProvider';
import { useSfx } from '@/features/sfx/SfxProvider';
import { documentDetail, mockReaderApi, renderWithApp } from '@/test/render';
import { FakeAudioContext } from '@/test/audio';

const doc = documentDetail();
const music: ImportedMedia = {
  id: '1'.repeat(32),
  name: 'My tune',
  kind: 'music',
  revision: 'a'.repeat(64),
  volume: 50,
  fadeMs: 200,
  loop: true,
  tags: [],
  available: true,
  durationSeconds: 3,
  sizeBytes: 48044,
};
const effect = {
  ...music,
  id: '2'.repeat(32),
  kind: 'effect' as const,
  name: 'My bell',
  loop: false,
};
const chapter = { ...music, id: '3'.repeat(32), name: 'Chapter tune' };

function Controls() {
  const { music: channel, state } = useMusic();
  const { sfx } = useSfx();
  const { controller } = usePlayer();
  return (
    <>
      <p>{state.assignedTitle}</p>
      <button onClick={() => void controller.load(doc, 0, false)}>Load</button>
      <button onClick={() => void controller.play('gesture')}>Play</button>
      <button onClick={() => controller.pause()}>Pause</button>
      <button onClick={() => channel.setEnabled(!state.enabled)}>Toggle music</button>
      <button
        onClick={() => {
          channel.setVolume(80);
          sfx.setVolume(60);
        }}
      >
        Adjust
      </button>
      <button onClick={() => sfx.setEnabled(true)}>Effects</button>
      <button onClick={() => void controller.seek(2)}>Second section</button>
    </>
  );
}

class StreamAudio {
  src = '';
  loop = false;
  paused = true;
  ended = false;
  onerror: (() => void) | null = null;
  play = vi.fn(async () => {
    this.paused = false;
  });
  pause = vi.fn(() => {
    this.paused = true;
  });
  load = vi.fn();
  removeAttribute = vi.fn();
}

function devices(closeFails = false) {
  const streams: StreamAudio[] = [];
  const contexts: FakeAudioContext[] = [];
  vi.stubGlobal(
    'Audio',
    class extends StreamAudio {
      constructor() {
        super();
        streams.push(this);
      }
    },
  );
  vi.stubGlobal(
    'AudioContext',
    class extends FakeAudioContext {
      constructor() {
        super();
        if (closeFails) this.close.mockRejectedValue(new Error('Already closed'));
        contexts.push(this);
      }
      createMediaElementSource() {
        return { connect: (gain: unknown) => gain };
      }
    },
  );
  return { streams, contexts };
}

async function openControls() {
  const user = userEvent.setup();
  const press = (name: string) => user.click(screen.getByRole('button', { name }));
  const view = renderWithApp(<Controls />);
  await press('Load');
  await screen.findByText('My tune');
  return { view, press };
}

it('waits for a pending assignment and unlocks only its stream when resuming', async () => {
  localStorage.setItem('ltts.musicEnabled', 'true');
  const { streams, contexts } = devices();
  let resolve!: (value: unknown) => void;
  const pending = new Promise((done) => {
    resolve = done;
  });
  const { calls } = mockReaderApi(doc, {
    [`GET /api/documents/${doc.id}/media`]: () => pending,
  });
  const user = userEvent.setup();
  renderWithApp(<Controls />);
  const play = screen.getByRole('button', { name: 'Play' });
  await user.click(screen.getByRole('button', { name: 'Load' }));
  expect(contexts).toHaveLength(0);
  await user.click(play);
  expect(calls.some((call) => call.path.startsWith('/music/'))).toBe(false);
  resolve([{ sectionIndex: null, media: music }]);
  await screen.findByText('My tune');
  await waitFor(() => expect(streams[0]?.paused).toBe(false));
  expect(calls.some((call) => call.path.startsWith('/music/'))).toBe(false);
  await user.click(screen.getByRole('button', { name: 'Pause' }));
  const stream = contexts.at(-1)!;
  stream.state = 'suspended';
  stream.resume.mockRejectedValueOnce(new DOMException('Blocked', 'NotAllowedError'));
  await user.click(play);
  expect(stream.state).toBe('running');
  expect(streams[0]?.paused).toBe(false);
  expect(localStorage.getItem('ltts.musicEnabled')).toBe('true');
});

it('reports rejected playback and discards a delayed rejection after its source is retired', async () => {
  const { streams } = devices(true);
  mockReaderApi(doc, {
    [`GET /api/documents/${doc.id}/media`]: [{ sectionIndex: null, media: music }],
  });
  const { view, press } = await openControls();
  await press('Toggle music');
  const stream = streams[0]!;
  stream.play.mockRejectedValueOnce(new Error('Playback denied'));
  await press('Play');
  await screen.findByText(/Couldn’t play/);
  await press('Pause');
  let fail!: (error: Error) => void;
  const slow = new Promise<void>((_resolve, reject) => {
    fail = reject;
  });
  stream.play.mockReturnValueOnce(slow);
  await press('Play');
  await press('Toggle music');
  await act(async () => fail(new Error('Replaced during load')));
  expect(screen.queryByText(/Couldn’t play/)).not.toBeInTheDocument();
  view.unmount();
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

it('plays the document bed and cue only after opt-in, scales gain, resumes and swaps at a section boundary', async () => {
  const { streams, contexts } = devices();
  const { calls } = mockReaderApi(doc, {
    [`GET /api/documents/${doc.id}/media`]: [
      { sectionIndex: null, media: music },
      { sectionIndex: null, media: effect },
      { sectionIndex: 1, media: chapter },
    ],
  });
  const { view, press } = await openControls();
  await press('Play');
  expect(streams).toHaveLength(0);
  await press('Toggle music');
  await press('Effects');
  await waitFor(() => expect(streams).toHaveLength(2));
  const [bed, cue] = streams as [StreamAudio, StreamAudio];
  expect(bed.src).toContain(`/api/documents/${doc.id}/media/${music.id}/audio`);
  expect(cue.loop).toBe(false);
  expect(bed.loop).toBe(true);
  await press('Adjust');
  expect(contexts[0]?.gains[0]?.gain.target).toBe(0.4);
  expect(contexts[1]?.gains[0]?.gain.target).toBe(0.3);
  await press('Pause');
  expect(bed.paused).toBe(true);
  cue.ended = true;
  const oneShotCount = cue.play.mock.calls.length;
  await press('Play');
  expect(bed.paused).toBe(false);
  expect(cue.play.mock.calls).toHaveLength(oneShotCount);
  await press('Second section');
  await screen.findByText('Chapter tune');
  expect(streams[2]?.src).toContain(chapter.id);
  expect(bed.removeAttribute).toHaveBeenCalledWith('src');
  expect(contexts[0]?.close).toHaveBeenCalled();
  expect(calls.some((c) => c.path.startsWith('/music/'))).toBe(false);
  act(() => streams[2]?.onerror?.());
  expect(await screen.findByRole('status')).toHaveTextContent('Chapter tune');
  view.unmount();
  expect(contexts.every((ctx) => ctx.state === 'closed')).toBe(true);
});

it('continues narration when a managed copy is missing or Web Audio is unavailable', async () => {
  devices();
  vi.stubGlobal('AudioContext', undefined);
  mockReaderApi(doc, {
    [`GET /api/documents/${doc.id}/media`]: [
      { sectionIndex: null, media: { ...music, available: false } },
      { sectionIndex: 0, media: effect },
    ],
  });
  renderWithApp(<Controls />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Load' }));
  await screen.findByText('My tune');
  await user.click(screen.getByRole('button', { name: 'Toggle music' }));
  await user.click(screen.getByRole('button', { name: 'Effects' }));
  await waitFor(() => expect(screen.getAllByRole('status')).toHaveLength(2));
});
