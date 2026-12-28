// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Tests for the playback controller's media events and audio cleanup.
 * Scope: Browser pause and end ordering, volume, stale events, and disposal during a queued
 *   sentence request. Uses an EventTarget-based audio element.
 * Does NOT belong: The rest of the state machine (controller.test.ts).
 */
import { describe, expect, it, vi } from 'vitest';
import type { ControllerDeps, PlayerDocument } from './controller';
import { PlaybackController } from './controller';

/** An audio element that finishes sentences like a browser: 'pause' (with `ended` set), then 'ended'. */
class BrowserLikeAudio extends EventTarget {
  src = '';
  currentTime = 0;
  playbackRate = 1;
  volume = 1;
  ended = false;
  paused = true;
  play = vi.fn(() => {
    this.ended = false;
    this.paused = false;
    return Promise.resolve();
  });
  pause = vi.fn(() => {
    this.paused = true;
  });
  removeAttribute() {
    this.src = '';
  }
  load = vi.fn();
  finishSentence() {
    this.ended = true;
    this.paused = true;
    this.dispatchEvent(new Event('pause'));
    this.dispatchEvent(new Event('ended'));
  }
}

const BOOK: PlayerDocument = {
  id: 'book',
  title: 'Book',
  segmentCount: 4,
  estimatedSeconds: 20,
  sections: [{ index: 0, title: 'One', startSegment: 0, segmentCount: 4 }],
};

function start(
  fetchSegment: ControllerDeps['fetchSegment'] = (_doc, index) =>
    Promise.resolve({ url: `/audio/${index}`, duration: 5 }),
) {
  const audio = new BrowserLikeAudio();
  const saveProgress = vi.fn();
  const controller = new PlaybackController(
    {
      media: audio,
      fetchSegment,
      saveProgress,
      toError: () => ({ code: 'x', message: 'x' }),
    },
    { voiceId: 'kokoro:af_heart', rate: 1, pace: 1 },
  );
  const statuses: string[] = [];
  controller.subscribe((state) => statuses.push(state.status));
  return { audio, controller, statuses, saveProgress };
}

describe('PlaybackController and its audio element', () => {
  it('unlocks companions only in an explicit Play gesture, before resuming prepared audio', async () => {
    const { controller, audio } = start();
    const unlock = vi.fn();
    const unsubscribe = controller.onPlayRequest(unlock);
    await controller.load(BOOK, 0, true);
    audio.finishSentence();
    await vi.waitFor(() => expect(controller.getState().status).toBe('playing'));
    controller.pause();
    await controller.play();
    expect(unlock).not.toHaveBeenCalled();
    controller.pause();
    audio.play.mockClear();
    const resume = controller.toggle();
    expect(unlock).toHaveBeenCalledBefore(audio.play);
    await resume;
    unsubscribe();
    controller.pause();
    await controller.play('gesture');
    expect(unlock).toHaveBeenCalledTimes(1);
  });

  it('clamps time seeks to the prepared clip and ignores nonfinite seeks', async () => {
    const { controller, audio } = start();
    await controller.load(BOOK, 0, false);
    controller.seekTime(1);
    expect(audio.currentTime).toBe(0);
    await controller.play();
    controller.seekTime(1.5);
    controller.seekTime(Number.NaN);
    expect(audio.currentTime).toBe(1.5);
    controller.seekTime(8);
    expect(controller.getState().currentTime).toBe(5);
    controller.seekTime(-1);
    expect(controller.getState().currentTime).toBe(0);
    expect(audio.play).toHaveBeenCalledOnce();
  });

  it('moves to the next sentence without ever reporting a pause', async () => {
    const { audio, controller, statuses } = start();
    await controller.load(BOOK, 0, true);
    statuses.length = 0;
    audio.finishSentence();
    await vi.waitFor(() => expect(controller.getState().segmentIndex).toBe(1));
    await vi.waitFor(() => expect(controller.getState().status).toBe('playing'));
    expect(statuses).not.toContain('paused');
    expect(audio.load).not.toHaveBeenCalled(); // Ready prefetch uses a single source hand-off.
  });

  it('still reports a pause in the middle of a sentence', async () => {
    const { audio, controller } = start();
    await controller.load(BOOK, 0, true);
    audio.paused = true;
    audio.dispatchEvent(new Event('pause')); // headphones unplugged, another app took the audio
    expect(controller.getState().status).toBe('paused');
  });

  it.each(['resolves', 'rejects with AbortError'])(
    'stays paused when a pending play() %s after Pause',
    async (outcome) => {
      const { audio, controller, statuses, saveProgress } = start();
      let settlePlay!: () => void;
      audio.play.mockImplementationOnce(() => {
        audio.paused = false;
        return new Promise<void>((resolve, reject) => {
          settlePlay =
            outcome === 'resolves'
              ? resolve
              : () => reject(new DOMException('Paused', 'AbortError'));
        });
      });
      const starting = controller.load(BOOK, 1, true);
      await vi.waitFor(() => expect(audio.play).toHaveBeenCalledOnce());
      expect(controller.getState().status).toBe('loading');
      audio.currentTime = 1.25;
      statuses.length = 0;
      controller.pause();
      for (const type of ['play', 'timeupdate', 'pause', 'ended']) {
        audio.dispatchEvent(new Event(type));
      }
      settlePlay();
      await starting;

      expect(controller.getState()).toMatchObject({
        status: 'paused',
        segmentIndex: 1,
        currentTime: 1.25,
        error: null,
        autoplayBlocked: false,
      });
      expect(statuses).not.toContain('playing');
      expect(audio.paused).toBe(true);
      expect(audio.play).toHaveBeenCalledOnce();
      expect(saveProgress).toHaveBeenCalledTimes(2);
      expect(saveProgress).toHaveBeenLastCalledWith('book', 1, 'kokoro:af_heart');

      await controller.play();
      expect(audio.src).toBe('/audio/1');
      expect(audio.load).not.toHaveBeenCalled();
      expect(controller.getState()).toMatchObject({
        status: 'playing',
        segmentIndex: 1,
        currentTime: 1.25,
      });
    },
  );

  it('ignores delayed media events that disagree with the new source or arrive after it was cleared', async () => {
    const { audio, controller } = start();
    await controller.load(BOOK, 0, true);
    await controller.next();
    audio.dispatchEvent(new Event('ended'));
    audio.dispatchEvent(new Event('pause'));
    expect(controller.getState()).toMatchObject({ segmentIndex: 1, status: 'playing' });
    // The clip reached its end, but the queued event arrives after the user pauses.
    audio.ended = true;
    audio.currentTime = 5;
    controller.pause();
    audio.dispatchEvent(new Event('play'));
    audio.dispatchEvent(new Event('ended'));
    expect(controller.getState()).toMatchObject({ segmentIndex: 1, status: 'paused' });
    await controller.seek(2);
    audio.currentTime = 42;
    for (const type of ['play', 'ended', 'timeupdate']) audio.dispatchEvent(new Event(type));
    expect(controller.getState()).toMatchObject({
      segmentIndex: 2,
      currentTime: 0,
      status: 'paused',
    });
  });

  it('aborts in-flight prefetch on close and ignores late responses after reopening', async () => {
    const oldRequests: { signal: AbortSignal; finish: () => void }[] = [];
    let reopen = false;
    const { audio, controller, saveProgress } = start(
      (_doc, index, _voice, _pace, _prefetch, signal) =>
        index === 0 || reopen
          ? Promise.resolve({ url: `/audio/${index}`, duration: 5 })
          : new Promise((resolve) => {
              oldRequests.push({
                signal,
                finish: () => resolve({ url: '/audio/obsolete', duration: 5 }),
              });
            }),
    );
    await controller.load(BOOK, 0, true);
    const loading = controller.next();
    expect(saveProgress).toHaveBeenLastCalledWith('book', 1, 'kokoro:af_heart');
    controller.unload();
    expect(audio.src).toBe('');
    expect(oldRequests).toHaveLength(3);
    expect(oldRequests.every(({ signal }) => signal.aborted)).toBe(true);
    reopen = true;
    await controller.load(BOOK, 1, true);
    for (const { finish } of oldRequests) finish();
    await loading;
    expect(audio.src).toBe('/audio/1');
    expect(controller.getState()).toMatchObject({ segmentIndex: 1, status: 'playing' });
  });

  it('sets the narration volume, kept between 0 and 1', () => {
    const { audio, controller } = start();
    controller.setVolume(0.85);
    expect(audio.volume).toBe(0.85);
    expect(controller.getState().volume).toBe(0.85);
    controller.setVolume(3);
    expect(audio.volume).toBe(1);
    controller.setVolume(-1);
    expect(audio.volume).toBe(0);
  });
});
