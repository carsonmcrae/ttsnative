// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Record a bounded utterance for local Windows transcription.
 * Scope: Optional installation, mic lifecycle and transcript delivery.
 * Does NOT belong: Persistent recordings or remote recognition.
 */
import { Mic, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/api/client';
import { PcmRecorder } from '@/lib/audio/pcmRecorder';
import { explainMicrophoneError, MicrophoneError } from '@/lib/audio/recorder';
import { encodeWav, resampleLinear } from '@/lib/audio/wav';
import { reportError, type ErrorReport } from '@/lib/errorReports';
import { Button } from './Button';
import { RecoverableError } from './RecoverableError';

type Status = { supported: boolean; installed: boolean };
type Phase = 'idle' | 'starting' | 'setup' | 'installing' | 'recording' | 'transcribing';
type Capture = {
  recorder: PcmRecorder;
  stop: AbortController;
  timer?: ReturnType<typeof setTimeout>;
};
export type DictationProps = Readonly<{ controls: string; onText: (text: string) => void }>;
const PATH = '/api/dictation';
const statusText: Partial<Record<Phase, string>> = {
  recording: 'Recording on this device. Up to 58 seconds per recording.',
  installing: 'Downloading offline dictation…',
  transcribing: 'Transcribing on this device…',
};

function failureMessage(failure: unknown) {
  return failure instanceof Error ? failure.message : 'Try dictation again.';
}

function release(capture: Capture) {
  clearTimeout(capture.timer);
  capture.stop.abort();
  capture.recorder.release();
}

export function NativeDictation({ controls, onText }: DictationProps) {
  const recording = useRef<Capture | null>(null);
  const receive = useRef(onText);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<{ report: ErrorReport; message: string }>();
  useEffect(() => {
    receive.current = onText;
  }, [onText]);
  useEffect(
    () => () => {
      const capture = recording.current;
      recording.current = null;
      if (capture) release(capture);
    },
    [],
  );

  function fail(failure: unknown, code: string, message: string) {
    setError({ report: reportError(failure, 'dictation', code), message });
    setPhase('idle');
  }

  function cancel() {
    const capture = recording.current;
    recording.current = null;
    if (capture) release(capture);
    setPhase('idle');
  }

  async function finish(capture: Capture) {
    clearTimeout(capture.timer);
    setPhase('transcribing');
    try {
      const clip = await capture.recorder.stop();
      if (recording.current !== capture) return;
      if (!clip.samples.some((sample) => Math.abs(sample) > 0.005)) {
        throw new Error('No speech was heard. Check your microphone and try again.');
      }
      const body = encodeWav(
        resampleLinear(clip.samples, clip.sampleRate, 16_000).slice(0, 960_000),
        16_000,
      );
      const result = await api<{ text: string }>(PATH + '/transcribe', {
        method: 'POST',
        body,
        signal: capture.stop.signal,
      });
      if (recording.current !== capture) return;
      if (!result.text)
        throw new Error('No speech was recognized. Try speaking closer to the microphone.');
      receive.current(result.text);
    } catch (failure) {
      if (recording.current === capture)
        fail(failure, 'transcription_failed', failureMessage(failure));
    } finally {
      if (recording.current === capture) cancel();
    }
  }

  async function start() {
    const capture: Capture = { recorder: new PcmRecorder(), stop: new AbortController() };
    recording.current = capture;
    setError(undefined);
    setPhase('starting');
    try {
      const status = await api<Status>(PATH, { signal: capture.stop.signal });
      if (recording.current !== capture) return;
      if (!status.supported)
        throw new Error('This offline transcription component requires Windows x64.');
      if (!status.installed) {
        cancel();
        setPhase('setup');
        return;
      }
      await capture.recorder.start(undefined, () => {
        if (recording.current !== capture) return;
        cancel();
        fail(
          new Error(),
          'microphone_disconnected',
          'Reconnect or choose a default microphone in Windows, then retry.',
        );
      });
      if (recording.current !== capture) {
        release(capture);
        return;
      }
      capture.timer = setTimeout(() => void finish(capture), 58_000);
      setPhase('recording');
    } catch (failure) {
      if (recording.current !== capture) return;
      cancel();
      if (failure instanceof MicrophoneError || failure instanceof DOMException) {
        const problem = explainMicrophoneError(failure);
        fail(
          failure,
          `microphone_${problem.code}`,
          problem.code === 'denied'
            ? 'Microphone access was blocked. Allow microphone access in Windows or browser site settings, then retry.'
            : `${problem.message} ${problem.hint ?? ''}`.trim(),
        );
        return;
      }
      fail(failure, 'microphone_start', failureMessage(failure));
    }
  }

  async function install() {
    setPhase('installing');
    try {
      await api<Status>(PATH + '/install', { method: 'POST' });
      setPhase('idle');
    } catch (failure) {
      fail(failure, 'install_failed', failureMessage(failure));
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {phase === 'setup' ? (
        <div className="space-y-2 text-sm">
          <p>
            Download offline English dictation (about 146 MiB). Requires 64-bit Windows and runs on
            the CPU. The model uses about 388 MB of memory. Whisper.cpp and the model use the MIT
            license.
          </p>
          <Button size="sm" onClick={() => void install()}>
            Download offline dictation
          </Button>
          <Button size="sm" onClick={cancel}>
            Cancel
          </Button>
        </div>
      ) : (
        <Button
          size="sm"
          aria-controls={controls}
          icon={phase === 'recording' ? <Square size={15} /> : <Mic size={15} />}
          loading={['starting', 'installing', 'transcribing'].includes(phase)}
          onClick={() => {
            if (phase === 'recording') void finish(recording.current!);
            else void start();
          }}
        >
          {phase === 'recording' ? 'Stop and transcribe' : 'Dictate'}
        </Button>
      )}
      {phase === 'recording' || phase === 'starting' || phase === 'transcribing' ? (
        <Button size="sm" onClick={cancel}>
          Cancel dictation
        </Button>
      ) : null}
      <span role="status" className="text-sm text-muted">
        {statusText[phase]}
      </span>
      {error ? <RecoverableError report={error.report}>{error.message}</RecoverableError> : null}
    </div>
  );
}
