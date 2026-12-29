// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Hear a word as written, as respelled and with its exact sounds, before saving it.
 * Scope: Asks the server for each clip once per voice, pace, text and sounds (listening again replays it),
 *   plays one clip at a time, and says which one is loading or playing and what went wrong.
 * Does NOT belong: Voice previews (useVoicePreview) or saving pronunciations.
 */
import { useRef, useState } from 'react';
import { api, describeError } from '@/api/client';
import type { components } from '@/api/schema.gen';
import { useClipPlayer } from '@/features/studio/useClipPlayer';

type PreviewClip = components['schemas']['PronunciationPreviewOut'];
export type Heard = 'written' | 'respelling' | 'sounds';
/** Exact sounds, and a voice that follows them when the reading voice doesn't. */
interface Exact {
  ipa: string;
  voiceId: string;
}

export function usePronunciationPreview(voiceId: string, pace = 1) {
  const player = useClipPlayer();
  const clips = useRef(new Map<string, string>());
  const [loading, setLoading] = useState<Heard | null>(null);
  const [heard, setHeard] = useState<{ kind: Heard; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const clip = async (kind: Heard, text: string, exact?: Exact): Promise<string | null> => {
    const body = { voiceId, text, respelling: kind === 'respelling', pace, ...exact };
    const key = JSON.stringify({ ...body, text: text.trim() });
    const known = clips.current.get(key);
    if (known) return known;
    setLoading(kind);
    try {
      const made = await api<PreviewClip>('/api/pronunciation-preview', {
        method: 'POST',
        json: body,
      });
      clips.current.set(key, made.audioUrl);
      return made.audioUrl;
    } catch (error_) {
      setError(describeError(error_));
      return null;
    } finally {
      setLoading(null);
    }
  };

  /** Plays the word one way; pressing it again while it plays stops it. */
  const hear = async (kind: Heard, text: string, exact?: Exact) => {
    setError(null);
    const url = await clip(kind, text, exact);
    if (!url) return;
    setHeard({ kind, url });
    player.toggle(url);
  };

  const playing = player.playing !== null && player.playing === heard?.url ? heard.kind : null;
  return { hear, loading, playing, error };
}

export type PronunciationPreview = ReturnType<typeof usePronunciationPreview>;
