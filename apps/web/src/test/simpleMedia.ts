// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Simulate the browser's end-of-playback media state in player tests.
 * Scope: The mocked Audio element and its ended event in jsdom.
 * Does NOT belong: Production playback controls.
 */
import { act } from '@testing-library/react';
import { expect, vi } from 'vitest';

export function playbackEnd() {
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
  return finishClip;
}

export function mediaElement() {
  const media = vi.mocked(HTMLMediaElement.prototype.play).mock.contexts.at(-1);
  expect(media).toBeInstanceOf(HTMLAudioElement);
  return media as HTMLAudioElement;
}
