// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Play short voice previews, one at a time, reusing audio already generated.
 * Scope: A single preview audio element, a per-(voice, text, pace) cache of direct audio URLs, loading/playing
 *   state per voice, cancellation of superseded requests and cleanup on unmount.
 * Does NOT belong: Document narration (PlaybackController).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, describeError, prepareAudio } from '@/api/client';
import { reportError, type ErrorReport } from '@/lib/errorReports';

export interface PreviewState {
  voiceId: string | null;
  status: 'idle' | 'loading' | 'playing';
  error: { voiceId: string; message: string; code: string; report: ErrorReport } | null;
}

export function useVoicePreview() {
  const [element] = useState(() => new Audio());
  const cache = useRef(new Map<string, string>());
  const pending = useRef<AbortController | null>(null);
  const [state, setState] = useState<PreviewState>({ voiceId: null, status: 'idle', error: null });

  useEffect(() => {
    const onEnded = () => setState((s) => ({ ...s, status: 'idle', voiceId: null }));
    element.addEventListener('ended', onEnded);
    const urls = cache.current;
    return () => {
      element.removeEventListener('ended', onEnded);
      element.pause();
      pending.current?.abort();
      urls.clear();
    };
  }, [element]);

  const stop = useCallback(() => {
    pending.current?.abort();
    element.pause();
    setState((s) =>
      s.status === 'idle' && !s.error ? s : { status: 'idle', voiceId: null, error: null },
    );
  }, [element]);

  /** Plays `text` (or the server's standard sample when it is blank) in the given voice. */
  const play = useCallback(
    async (voiceId: string, text: string, pace = 1) => {
      pending.current?.abort();
      const controller = new AbortController();
      pending.current = controller;
      element.pause();
      const sample = text.trim();
      const key = JSON.stringify([voiceId, pace, sample]);
      setState({ voiceId, status: 'loading', error: null });
      try {
        let url = cache.current.get(key);
        if (!url) {
          const result = await prepareAudio(`/api/voices/${voiceId}/preview`, {
            method: 'POST',
            json: { text: sample || null, pace },
            signal: controller.signal,
          });
          if (controller.signal.aborted) return;
          url = result.url;
          cache.current.set(key, url);
        }
        element.setAttribute('src', url);
        await element.play();
        if (!controller.signal.aborted) setState({ voiceId, status: 'playing', error: null });
      } catch (error) {
        if (controller.signal.aborted) return;
        cache.current.delete(key);
        setState({
          voiceId: null,
          status: 'idle',
          error: {
            voiceId,
            report: reportError(error, 'runtime', 'playback_failed'),
            message: describeError(error),
            code: error instanceof ApiError ? error.code : 'preview_failed',
          },
        });
      }
    },
    [element],
  );

  return { state, play, stop };
}
