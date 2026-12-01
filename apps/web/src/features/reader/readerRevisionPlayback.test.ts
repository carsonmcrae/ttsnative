// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise listening-position recovery around successful, failed and conflicting edits.
 * Scope: Real query cache snapshots with a controllable playback controller.
 * Does NOT belong: Synthesizing audio or mounting reader dialogs.
 */
import { QueryClient } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { ApiError } from '@/api/client';
import { keys } from '@/api/queries';
import type { PlayerState } from '@/features/player/controller';
import { documentDetail, sectionText } from '@/test/render';
import { saveReaderRevision } from './readerRevisionPlayback';

const doc = documentDetail({
  progress: { segmentIndex: 1, updatedAt: '2026-11-29T12:00:00Z', percent: 25, voiceId: null },
});
const bookKey = keys.document(doc.id);
const sectionKey = keys.section(doc.id, 0);
function playback(status: PlayerState['status'] = 'playing') {
  const state: PlayerState = {
    document: doc,
    status,
    segmentIndex: 1,
    rate: 1,
    pace: 1,
    duration: 1,
    currentTime: 0,
    error: null,
    sleep: null,
    volume: 1,
    voiceId: 'kokoro:alpha',
    sentenceRepetitions: 1,
  };
  const client = new QueryClient();
  client.setQueryData(bookKey, doc);
  client.setQueryData(sectionKey, sectionText(doc, 0));
  const player = {
    getState: () => state,
    sectionAt: (index: number) =>
      state.document?.sections.find(
        (s) => index >= s.startSegment && index < s.startSegment + s.segmentCount,
      ),
    pause: vi.fn(() => {
      state.status = 'paused';
    }),
    play: vi.fn(async () => {}),
    unload: vi.fn(),
    load: vi.fn(async () => {}),
  };
  const save = (change: () => Promise<unknown>, done?: () => void) =>
    saveReaderRevision(doc, player, client, change, done);
  return { state, client, player, save };
}

it('reloads saved progress and skip data after a conflict even if section data could not refresh', async () => {
  const { client, player, save } = playback('loading');
  client.setQueryData([...bookKey, 'styles'], {
    segments: [
      { index: 0, skip: 'manual' },
      { index: 1, skip: null },
    ],
  });
  const closed = vi.fn();
  await save(async () => {
    await client.invalidateQueries({ queryKey: sectionKey });
    client.setQueryData(bookKey, { ...doc, progress: { ...doc.progress, segmentIndex: 3 } });
    throw new ApiError(409, { code: 'stale_revision', message: 'Reload.' });
  }, closed);
  expect(player.pause).toHaveBeenCalledWith(false);
  expect(player.load).toHaveBeenCalledWith(
    expect.objectContaining({ skipped: new Set([0]) }),
    3,
    true,
    true,
  );
  expect(closed).not.toHaveBeenCalled();
});
it.each(['absent', 'invalid'] as const)(
  'unloads obsolete audio when the refreshed book is %s',
  async (condition) => {
    const { client, save, player } = playback();
    await save(async () => {
      if (condition === 'absent') client.removeQueries({ queryKey: bookKey, exact: true });
      else await client.invalidateQueries({ queryKey: bookKey, exact: true });
    });
    expect(player.unload).toHaveBeenCalledOnce();
    expect(player.load).not.toHaveBeenCalled();
  },
);
it('honors a new play or seek decision made while an edit is saving', async () => {
  for (const status of ['playing', 'loading'] as const) {
    const { state, save, player } = playback('paused');
    await save(async () => {
      state.segmentIndex = 2;
      state.status = status;
    });
    expect(player.load).toHaveBeenCalledWith(expect.anything(), 2, true, true);
  }
});
it('preserves a different open book and handles a player without a section', async () => {
  const { state, client, save, player } = playback();
  state.document = null;
  await save(async () => {});
  expect(player.load).not.toHaveBeenCalled();
  state.document = { ...doc, sections: [] };
  await save(async () => {
    client.setQueryData(bookKey, { ...doc, sections: [], progress: null });
  });
  expect(player.load).toHaveBeenCalledWith(expect.anything(), 1, true, true);
});
it.each(['unchanged', 'different book', 'moved', 'playing', 'initially paused'] as const)(
  'handles a save failure while %s',
  async (condition) => {
    const { state, save, player } = playback(
      condition === 'initially paused' ? 'paused' : 'playing',
    );
    await save(async () => {
      if (condition === 'different book') state.document = { ...doc, id: 'other' };
      if (condition === 'moved') state.segmentIndex = 3;
      if (condition === 'playing') state.status = 'playing';
      throw new Error('Insufficient disk space');
    });
    expect(player.play).toHaveBeenCalledTimes(condition === 'unchanged' ? 1 : 0);
    expect(player.load).not.toHaveBeenCalled();
  },
);
