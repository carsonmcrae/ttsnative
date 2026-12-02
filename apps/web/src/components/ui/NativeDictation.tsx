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
import { listInputs, PcmRecorder, type AudioInput } from '@/lib/audio/pcmRecorder';
import { DICTATION_INPUT_KEY, readDeviceSetting, saveDeviceSetting } from '@/lib/deviceSettings';
import { explainMicrophoneError, MicrophoneError } from '@/lib/audio/recorder';
import { encodeWav, resampleLinear } from '@/lib/audio/wav';
import { reportError, type ErrorReport } from '@/lib/errorReports';
import { Button } from './Button';
import { RecoverableError } from './RecoverableError';

type Status = { supported: boolean; installed: boolean };
type Phase =
  'idle' | 'starting' | 'setup' | 'installing' | 'recording' | 'testing' | 'transcribing';
type Capture = {
  recorder: PcmRecorder;
  stop: AbortController;
  timer?: ReturnType<typeof setTimeout>;
  meter?: ReturnType<typeof setInterval>;
};
export type DictationProps = Readonly<{ controls: string; onText: (text: string) => void }>;
const PATH = '/api/dictation';
const statusText: Partial<Record<Phase, string>> = {
  recording: 'Listening on this device…',
  testing: 'Speak to check the input level. The test does not transcribe.',
  installing: 'Downloading offline dictation…',
  transcribing: 'Transcribing on this device…',
};

function failureMessage(failure: unknown) {
  return failure instanceof Error ? failure.message : 'Try dictation again.';
}

function release(capture: Capture) {
  clearTimeout(capture.timer);
  clearInterval(capture.meter);
  capture.stop.abort();
  capture.recorder.release();
}

export function NativeDictation({ controls, onText }: DictationProps) {
  const recording = useRef<Capture | null>(null);
  const receive = useRef(onText);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<{ report: ErrorReport; message: string }>();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [input, setInput] = useState(() => {
    const saved = readDeviceSetting(DICTATION_INPUT_KEY);
    return typeof saved === 'string' ? saved : '';
  });
  const [inputs, setInputs] = useState<AudioInput[]>([]);
  const [level, setLevel] = useState(0);
  const listening = phase === 'recording' || phase === 'testing';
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
    clearInterval(capture.meter);
    setPhase('transcribing');
    try {
      const clip = await capture.recorder.stop();
      if (recording.current !== capture) return;
      if (!clip.samples.some((sample) => Math.abs(sample) > 0.005)) {
        throw new Error('No speech was heard. Open Microphone settings and test your input.');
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
        throw new Error(
          'No speech was recognized. Test your input in Microphone settings and try again.',
        );
      receive.current(result.text);
    } catch (failure) {
      if (recording.current === capture)
        fail(failure, 'transcription_failed', failureMessage(failure));
    } finally {
      if (recording.current === capture) cancel();
    }
  }

  async function refreshInputs() {
    try {
      setInputs(await listInputs());
    } catch (failure) {
      setError({
        report: reportError(failure, 'dictation', 'microphone_list'),
        message: 'Couldn’t list microphones. Check microphone access and try again.',
      });
    }
  }

  async function start(testOnly = false) {
    const capture: Capture = { recorder: new PcmRecorder(), stop: new AbortController() };
    recording.current = capture;
    setError(undefined);
    setLevel(0);
    setPhase('starting');
    try {
      if (!testOnly) {
        const status = await api<Status>(PATH, { signal: capture.stop.signal });
        if (recording.current !== capture) return;
        if (!status.supported)
          throw new Error('This offline transcription component requires Windows x64.');
        if (!status.installed) {
          cancel();
          setPhase('setup');
          return;
        }
      }
      await capture.recorder.start(input || undefined, () => {
        if (recording.current !== capture) return;
        cancel();
        fail(
          new Error(),
          'microphone_disconnected',
          'Reconnect the microphone or select another one in Microphone settings, then retry.',
        );
      });
      if (recording.current !== capture) {
        release(capture);
        return;
      }
      capture.meter = setInterval(() => setLevel(capture.recorder.level()), 100);
      if (testOnly) {
        void refreshInputs();
        capture.timer = setTimeout(cancel, 15_000);
        setPhase('testing');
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
          disabled={phase === 'testing'}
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
      {listening ? <meter aria-label="Microphone level" min={0} max={1} value={level} /> : null}
      {error ? <RecoverableError report={error.report}>{error.message}</RecoverableError> : null}
      <Button
        size="sm"
        aria-expanded={settingsOpen}
        disabled={phase !== 'idle'}
        onClick={() => {
          setSettingsOpen(!settingsOpen);
          if (!settingsOpen) void refreshInputs();
        }}
      >
        Microphone settings
      </Button>
      {settingsOpen ? (
        <div className="flex w-full flex-wrap items-end gap-3 rounded-lg border border-line p-3">
          <label className="grid gap-1 text-sm">
            Dictation microphone
            <select
              className="rounded-md border border-line bg-surface px-2 py-1"
              value={input}
              disabled={phase !== 'idle'}
              onChange={(event) => {
                setInput(event.target.value);
                saveDeviceSetting(DICTATION_INPUT_KEY, event.target.value);
              }}
            >
              <option value="">System default</option>
              {input && !inputs.some((device) => device.deviceId === input) ? (
                <option value={input}>Previously selected microphone</option>
              ) : null}
              {inputs.map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label}
                </option>
              ))}
            </select>
          </label>
          <Button
            size="sm"
            disabled={phase !== 'idle' && phase !== 'testing'}
            onClick={() => {
              if (phase === 'testing') cancel();
              else void start(true);
            }}
          >
            {phase === 'testing' ? 'Stop microphone test' : 'Test microphone'}
          </Button>
          <p className="w-full text-sm text-muted">
            Speak and watch the microphone level. If it stays still, try another input or check
            Windows Settings under System → Sound → Input.
          </p>
        </div>
      ) : null}
    </div>
  );
}
