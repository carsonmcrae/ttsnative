// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Play an unsaved passage through the local narration queue.
 * Scope: Preview-sized chunks and an in-memory reading session that reuses the playback controller.
 * Does NOT belong: Library documents, device navigation, or editor state.
 */
import { describeError, prepareAudio } from '@/api/client';
import { reportError } from '@/lib/errorReports';
import { readNarrationVolume } from '@/features/mixer/narration';
import { PlaybackController, type MediaLike } from '@/features/player/controller';

export const SIMPLE_TTS_CHAR_LIMIT = 6000;
const PREVIEW_CHAR_LIMIT = 400;
const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });

// Ignore soft wraps when finding sentences. Keep UTF-16 offsets aligned with the editor.
function unwrap(text: string) {
  return text.replaceAll(/\r\n|[\r\n]/gu, (line, index: number) =>
    /[\r\n]/u.test(text.charAt(index - 1) + text.charAt(index + line.length))
      ? line
      : ' '.repeat(line.length),
  );
}

export function textFromPosition(
  text: string,
  position: number | undefined,
  fromSentence: boolean,
): string {
  const cursor = position ?? 0;
  if (!fromSentence) return text.slice(cursor);
  return text.slice(sentences.segment(unwrap(text)).containing(cursor)?.index ?? cursor);
}

function splitLongSentence(text: string): string[] {
  const characters = Array.from(text.trim());
  const chunks: string[] = [];
  let offset = 0;
  while (offset < characters.length) {
    const window = characters.slice(offset, offset + PREVIEW_CHAR_LIMIT);
    const next = characters[offset + window.length];
    const lastSpace =
      next && !/\s/u.test(next) ? window.findLastIndex((char) => /\s/u.test(char)) : -1;
    // Prefer a clause break sufficiently near the limit rather than cutting a phrase in two.
    const clause = next
      ? window.findLastIndex(
          (char, i) =>
            i >= window.length * 0.55 && /[,;:–—]/u.test(char) && /\s/u.test(window[i + 1] ?? next),
        )
      : -1;
    const limit = lastSpace > 0 ? lastSpace : window.length;
    const end = clause >= 0 ? clause + 1 : limit;
    const chunk = window.slice(0, end).join('').trim();
    if (chunk) chunks.push(chunk);
    offset += end;
  }
  return chunks;
}

export function speechChunks(text: string, perSentence = false): string[] {
  // Batch whole sentences where possible. Only a sentence beyond the engine request limit splits.
  const chunks: string[] = [];
  let batch = '';
  for (const { segment } of sentences.segment(unwrap(text.trim()))) {
    if (perSentence || Array.from(batch + segment).length > PREVIEW_CHAR_LIMIT) {
      if (batch.trim()) chunks.push(batch.trim());
      batch = '';
    }
    if (Array.from(segment.trim()).length > PREVIEW_CHAR_LIMIT)
      chunks.push(...splitLongSentence(segment));
    else batch += segment;
  }
  if (batch.trim()) chunks.push(batch.trim());
  return chunks;
}

export function createSimplePlayback(media: MediaLike) {
  let chunks: string[] = [];
  const takes = new Map<number, number>();
  const controller = new PlaybackController(
    {
      media,
      fetchSegment: (_id, index, voiceId, pace, _prefetch, signal) =>
        prepareAudio('/api/voices/' + voiceId + '/preview', {
          method: 'POST',
          json: { text: chunks[index], pace, take: takes.get(index) },
          signal,
        }),
      saveProgress: () => {},
      toError: (error) => ({
        code: 'playback_error',
        report: reportError(error, 'runtime', 'playback_failed'),
        message: describeError(error),
      }),
    },
    { voiceId: 'kokoro:af_heart', rate: 1, pace: 1 },
  );

  function start(text: string, voiceId: string, engineId?: string) {
    controller.unload();
    takes.clear();
    // Keep generative Chatterbox requests short, like Library sentence playback.
    chunks = speechChunks(text, engineId === 'chatterbox');
    if (!chunks.length) return Promise.resolve();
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

  function retake() {
    const { segmentIndex } = controller.getState();
    takes.set(segmentIndex, ((takes.get(segmentIndex) ?? 0) % 999) + 1);
    // Refresh synchronously drops this clip, including any in-flight request, and resets its position.
    void controller.refreshAudio([segmentIndex]);
    void controller.play();
  }

  return {
    controller,
    start,
    retake,
    takeAt: (index: number) => takes.get(index),
    passageAt: (index: number) => chunks[index],
  };
}
