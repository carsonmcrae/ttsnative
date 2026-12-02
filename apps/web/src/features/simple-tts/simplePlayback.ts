// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Play an unsaved passage through the local narration queue.
 * Scope: Preview-sized chunks and an in-memory reading session that reuses the playback controller.
 * Does NOT belong: Library documents, device navigation, or editor state.
 */
import { describeError, prepareAudio } from '@/api/client';
import { readNarrationVolume } from '@/features/mixer/narration';
import { PlaybackController, type MediaLike } from '@/features/player/controller';

export const SIMPLE_TTS_CHAR_LIMIT = 6000;
const PREVIEW_CHAR_LIMIT = 400;
const FIRST_CLIP_CHAR_LIMIT = 240;

export function speechChunks(text: string): string[] {
  const characters = Array.from(text.trim());
  const chunks: string[] = [];
  let offset = 0;
  while (offset < characters.length) {
    // A shorter first clip plays sooner. The controller prepares subsequent clips while it plays.
    const size = chunks.length === 0 ? FIRST_CLIP_CHAR_LIMIT : PREVIEW_CHAR_LIMIT;
    const window = characters.slice(offset, offset + size);
    const next = characters[offset + window.length];
    const lastSpace =
      next && !/\s/u.test(next) ? window.findLastIndex((char) => /\s/u.test(char)) : -1;
    const end = lastSpace > 0 ? lastSpace : window.length;
    const chunk = window.slice(0, end).join('').trim();
    if (chunk) chunks.push(chunk);
    offset += end;
  }
  return chunks;
}

export function createSimplePlayback(media: MediaLike) {
  let chunks: string[] = [];
  const controller = new PlaybackController(
    {
      media,
      fetchSegment: (_id, index, voiceId, pace, _prefetch, signal) =>
        prepareAudio('/api/voices/' + voiceId + '/preview', {
          method: 'POST',
          json: { text: chunks[index], pace },
          signal,
        }),
      saveProgress: () => {},
      toError: (error) => ({ code: 'playback_error', message: describeError(error) }),
    },
    { voiceId: 'kokoro:af_heart', rate: 1, pace: 1 },
  );

  function start(text: string, voiceId: string) {
    controller.unload();
    chunks = speechChunks(text);
    void controller.setVoice(voiceId);
    controller.setVolume(readNarrationVolume() / 100);
    return controller.load(
      {
        id: 'simple-tts',
        title: 'Simple TTS',
        segmentCount: chunks.length,
        estimatedSeconds: 0,
        sections: [],
      },
      0,
      true,
    );
  }

  return { controller, start };
}
