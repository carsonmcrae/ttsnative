// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Compare a typed respelling with a short, locally recorded pronunciation.
 * Scope: Explicit microphone request, six-second capture, playback and automatic cleanup.
 * Does NOT belong: Saving recordings, speech recognition or applying pronunciation rules.
 */
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { explainMicrophoneError, MicRecorder } from '@/lib/audio/recorder';

const CAPTURE_MS = 6000;
type Phase = 'idle' | 'requesting' | 'recording' | 'finishing';

export function PronunciationReference() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState('');
  const [url, setUrl] = useState<string>();
  const capture = useRef<MicRecorder | null>(null);
  const timer = useRef<ReturnType<typeof globalThis.setTimeout> | undefined>(undefined);

  useEffect(() => {
    return () => {
      globalThis.clearTimeout(timer.current);
      capture.current?.release();
      capture.current = null;
    };
  }, []);

  useEffect(() => {
    if (url) return () => URL.revokeObjectURL(url);
  }, [url]);

  async function finish() {
    const recorder = capture.current;
    if (!recorder || !timer.current) return;
    globalThis.clearTimeout(timer.current);
    timer.current = undefined;
    setPhase('finishing');
    try {
      const clip = await recorder.stop();
      if (capture.current !== recorder) return;
      if (clip.size) setUrl(URL.createObjectURL(clip));
      else setError('No audio was recorded. Check your microphone, then try again.');
    } catch {
      if (capture.current === recorder) setError('The recording could not be finished.');
    } finally {
      if (capture.current === recorder) {
        recorder.release();
        capture.current = null;
        setPhase('idle');
      }
    }
  }

  async function record() {
    setError('');
    setUrl(undefined);
    setPhase('requesting');
    const recorder = new MicRecorder();
    capture.current = recorder;
    try {
      await recorder.start();
      if (capture.current !== recorder) {
        recorder.release();
        return;
      }
      setPhase('recording');
      timer.current = globalThis.setTimeout(() => void finish(), CAPTURE_MS);
    } catch (error_) {
      recorder.release();
      if (capture.current === recorder) {
        capture.current = null;
        setError(explainMicrophoneError(error_).message);
        setPhase('idle');
      }
    }
  }

  return (
    <details className="rounded-md border border-line px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium">Record a pronunciation reference</summary>
      <p className="my-2 text-muted">
        Speak the word or phrase, then compare your recording with the typed respelling. The
        recording is kept in memory until you close this dialog. Only the typed rule is saved.
      </p>
      {phase === 'recording' ? (
        <Button size="sm" onClick={() => void finish()}>
          Stop recording
        </Button>
      ) : (
        <Button size="sm" disabled={phase !== 'idle'} onClick={() => void record()}>
          {url ? 'Record again' : 'Start recording'}
        </Button>
      )}
      <StatusRegion className="mt-2 text-muted">
        {phase === 'requesting' ? 'Waiting for microphone permission…' : null}
        {phase === 'recording' ? 'Recording for up to six seconds…' : null}
        {phase === 'finishing' ? 'Preparing your recording…' : null}
      </StatusRegion>
      {url ? (
        <>
          {/* The listener’s own short reference. The editable spelling is directly above it. */}
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <audio
            controls
            src={url}
            className="mt-2 w-full"
            aria-label="Your pronunciation recording"
          />
        </>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
    </details>
  );
}
