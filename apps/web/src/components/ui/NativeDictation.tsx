// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Record a bounded utterance for transcription on the local host.
 * Scope: Optional installation, mic lifecycle and transcript delivery.
 * Does NOT belong: Persistent recordings or remote recognition.
 */
import { Mic, Square } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { api } from '@/api/client';
import type { components } from '@/api/schema.gen';
import { listInputs, PcmRecorder, type AudioInput } from '@/lib/audio/pcmRecorder';
import { DICTATION_INPUT_KEY, readDeviceSetting, saveDeviceSetting } from '@/lib/deviceSettings';
import { explainMicrophoneError, MicrophoneError } from '@/lib/audio/recorder';
import { encodeWav, resampleLinear } from '@/lib/audio/wav';
import { reportError, type ErrorReport } from '@/lib/errorReports';
import { Button } from './Button';
import { Field, Select } from './Field';
import { Banner } from './Feedback';

type Status = components['schemas']['DictationStatus'];
type Phase =
  'idle' | 'starting' | 'setup' | 'installing' | 'recording' | 'testing' | 'transcribing';
type MicrophonePermission = 'Not checked' | 'Allowed' | 'Blocked' | 'Could not check';
type ActiveInput = ReturnType<PcmRecorder['activeInput']>;
type DictationError = { report: ErrorReport | false; message: string };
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
  testing: 'Speak to check the input level.',
  installing: 'Setting up offline dictation…',
  transcribing: 'Transcribing on this device…',
};

function failureMessage(failure: unknown) {
  return failure instanceof Error ? failure.message : 'Try dictation again.';
}

function microphoneTroubleshooting(problem: MicrophoneError, selectedInput: string) {
  if (problem.code === 'denied') {
    return 'Microphone access was blocked. Allow microphone access in your system or browser site settings, then retry.';
  }
  if (problem.code === 'no-device' && selectedInput) {
    return 'The selected microphone is unavailable. Reconnect it or choose another input in Microphone settings.';
  }
  return `${problem.message} ${problem.hint ?? ''}`.trim();
}

function release(capture: Capture) {
  clearTimeout(capture.timer);
  clearInterval(capture.meter);
  capture.stop.abort();
  capture.recorder.release();
}

function useDictationShortcut(controls: string) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const editor = document.getElementById(controls);
    const handleShortcut = (event: KeyboardEvent) => {
      if (event.code !== 'KeyD' || !event.altKey || !event.shiftKey || event.repeat) return;
      event.preventDefault();
      button.current?.click();
    };
    editor?.addEventListener('keydown', handleShortcut);
    return () => editor?.removeEventListener('keydown', handleShortcut);
  }, [controls]);
  return button;
}

function DictationSetup({
  status,
  onInstall,
  onCancel,
}: Readonly<{
  status: Status | undefined;
  onInstall: () => void;
  onCancel: () => void;
}>) {
  const buildsSource = status?.setup === 'source-build';
  const missingTools = status?.buildToolsReady === false;
  return (
    <div className="space-y-2 text-sm">
      <p>
        {buildsSource
          ? 'Build Whisper.cpp from verified source and download the English model (up to 160 MB). The local build may take a few minutes.'
          : 'Download offline English dictation (up to 146 MiB).'}{' '}
        Transcription runs on the CPU, and the model uses about 388 MB of memory. Whisper.cpp and
        the model use the MIT license.
      </p>
      {missingTools ? (
        <output>
          Install CMake and your system’s C/C++ build tools, including make. On a Mac, you can use
          Apple’s Command Line Tools for Xcode. On Linux, use your distribution’s development tools.
          Close setup and select Dictate again to check them.
        </output>
      ) : null}
      <Button size="sm" onClick={onInstall} disabled={missingTools}>
        {buildsSource ? 'Build and download offline dictation' : 'Download offline dictation'}
      </Button>
      <Button size="sm" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}

interface MicrophonePanelProps {
  phase: Phase;
  input: string;
  inputs: readonly AudioInput[];
  activeInput: ActiveInput;
  permission: MicrophonePermission;
  peak: number;
  onInputChange: (deviceId: string) => void;
  onTest: () => void;
}

function inputActivity(activeInput: ActiveInput, peak: number) {
  if (activeInput?.muted) return 'The browser reports that the microphone track is muted.';
  if (peak >= 0.05) return 'Audio activity detected. This test does not recognize speech.';
  if (peak > 0) return 'Very quiet input. Move closer or raise the system input volume.';
  return 'No audio activity yet. Speak and check the physical mute switch.';
}

function MicrophonePanel({
  phase,
  input,
  inputs,
  activeInput,
  permission,
  peak,
  onInputChange,
  onTest,
}: Readonly<MicrophonePanelProps>) {
  return (
    <div className="flex w-full flex-wrap items-end gap-3 rounded-lg border border-line p-3">
      <Field label="Dictation microphone" className="max-w-full min-w-0">
        {({ id }) => (
          <Select
            id={id}
            value={input}
            disabled={phase !== 'idle'}
            onChange={(event) => onInputChange(event.currentTarget.value)}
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
          </Select>
        )}
      </Field>
      <Button size="sm" disabled={phase !== 'idle' && phase !== 'testing'} onClick={onTest}>
        {phase === 'testing' ? 'Stop microphone test' : 'Test microphone'}
      </Button>
      <div className="w-full space-y-1 text-sm text-muted">
        <p>Microphone access: {permission}</p>
        {activeInput?.label ? <p>Input opened: {activeInput.label}</p> : null}
        {permission === 'Allowed' ? <p>{inputActivity(activeInput, peak)}</p> : null}
      </div>
      <p className="w-full text-sm text-muted">
        Speak and watch the microphone level. If it stays still, try another input or check the
        input volume in your system sound settings.
      </p>
    </div>
  );
}

interface DictationControlsProps {
  fieldId: string;
  button: RefObject<HTMLButtonElement | null>;
  phase: Phase;
  setupStatus: Status | undefined;
  level: number;
  error: DictationError | undefined;
  settingsOpen: boolean;
  onDictate: () => void;
  onCancel: () => void;
  onInstall: () => void;
  onToggleSettings: () => void;
  children: ReactNode;
}

function DictationControls({
  fieldId,
  button,
  phase,
  setupStatus,
  level,
  error,
  settingsOpen,
  onDictate,
  onCancel,
  onInstall,
  onToggleSettings,
  children,
}: Readonly<DictationControlsProps>) {
  const settingsButton = (
    <Button
      size="sm"
      aria-expanded={settingsOpen}
      disabled={phase !== 'idle'}
      onClick={onToggleSettings}
    >
      Microphone settings
    </Button>
  );
  return (
    <div className="flex flex-wrap items-center gap-2">
      {phase === 'setup' ? (
        <DictationSetup status={setupStatus} onInstall={onInstall} onCancel={onCancel} />
      ) : (
        <Button
          ref={button}
          size="sm"
          aria-controls={fieldId}
          aria-keyshortcuts="Alt+Shift+D"
          title="Alt+Shift+D in the editor"
          icon={phase === 'recording' ? <Square size={15} /> : <Mic size={15} />}
          loading={['starting', 'installing', 'transcribing'].includes(phase)}
          disabled={phase === 'testing'}
          onClick={onDictate}
        >
          {phase === 'recording' ? 'Stop and transcribe' : 'Dictate'}
        </Button>
      )}
      {phase === 'recording' || phase === 'starting' || phase === 'transcribing' ? (
        <Button size="sm" onClick={onCancel}>
          Cancel dictation
        </Button>
      ) : null}
      <output className="text-sm text-muted">{statusText[phase]}</output>
      {phase === 'recording' || phase === 'testing' ? (
        <meter aria-label="Microphone level" min={0} max={1} value={level} />
      ) : null}
      {error ? (
        <Banner tone="error" report={error.report}>
          <p className="mb-2">{error.message}</p>
          {settingsButton}
        </Banner>
      ) : (
        settingsButton
      )}
      {children}
    </div>
  );
}

function dictationAudio(samples: Float32Array, sampleRate: number) {
  return encodeWav(resampleLinear(samples, sampleRate, 16_000).slice(0, 960_000), 16_000);
}
function useNativeDictation(onText: DictationProps['onText']) {
  const recording = useRef<Capture | null>(null);
  const receive = useRef(onText);
  const [phase, setPhase] = useState<Phase>('idle');
  const [setupStatus, setSetupStatus] = useState<Status>();
  const [error, setError] = useState<DictationError>();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [input, setInput] = useState(() => {
    const saved = readDeviceSetting(DICTATION_INPUT_KEY);
    return typeof saved === 'string' ? saved : '';
  });
  const [inputs, setInputs] = useState<AudioInput[]>([]);
  const [level, setLevel] = useState(0);
  const [peak, setPeak] = useState(0);
  const [activeInput, setActiveInput] = useState<ActiveInput>();
  const [permission, setPermission] = useState<MicrophonePermission>('Not checked');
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

  function guide(message: string) {
    setError({ report: false, message });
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
        guide('No speech was heard. Open Microphone settings and test your input.');
        return;
      }
      const body = dictationAudio(clip.samples, clip.sampleRate);
      const result = await api<{ text: string }>(PATH + '/transcribe', {
        method: 'POST',
        body,
        signal: capture.stop.signal,
      });
      if (recording.current !== capture) return;
      if (!result.text) {
        guide('No speech was recognized. Test your input in Microphone settings and try again.');
        return;
      }
      receive.current(result.text);
    } catch (error_) {
      if (recording.current === capture)
        fail(error_, 'transcription_failed', failureMessage(error_));
    } finally {
      if (recording.current === capture) cancel();
    }
  }

  async function refreshInputs() {
    try {
      setInputs(await listInputs());
    } catch (error_) {
      setError({
        report: reportError(error_, 'dictation', 'microphone_list'),
        message: 'Couldn’t list microphones. Check microphone access and try again.',
      });
    }
  }

  function checkSetup(status: Status) {
    if (!status.supported) {
      cancel();
      guide(
        'Set up a verified Whisper.cpp runtime on this computer before using offline dictation.',
      );
      return false;
    }
    if (status.installed) return true;
    cancel();
    setSetupStatus(status);
    setPhase('setup');
    return false;
  }

  function handleStartFailure(error_: unknown) {
    if (error_ instanceof MicrophoneError || error_ instanceof DOMException) {
      const problem = explainMicrophoneError(error_);
      setPermission(problem.code === 'denied' ? 'Blocked' : 'Could not check');
      const message = microphoneTroubleshooting(problem, input);
      if (problem.code === 'unknown') fail(error_, 'microphone_unknown', message);
      else guide(message);
      return;
    }
    fail(error_, 'microphone_start', failureMessage(error_));
  }

  async function start(testOnly = false) {
    const capture: Capture = { recorder: new PcmRecorder(), stop: new AbortController() };
    recording.current = capture;
    setError(undefined);
    setLevel(0);
    setPeak(0);
    setActiveInput(undefined);
    setPhase('starting');
    try {
      if (!testOnly) {
        const status = await api<Status>(PATH, { signal: capture.stop.signal });
        if (recording.current !== capture || !checkSetup(status)) return;
      }
      await capture.recorder.start(input || undefined, () => {
        if (recording.current !== capture) return;
        cancel();
        guide('Reconnect the microphone or select another one in Microphone settings, then retry.');
      });
      if (recording.current !== capture) {
        release(capture);
        return;
      }
      setPermission('Allowed');
      setActiveInput(capture.recorder.activeInput());
      capture.meter = setInterval(() => {
        const currentLevel = capture.recorder.level();
        setLevel(currentLevel);
        setPeak((previous) => Math.max(previous, currentLevel));
        setActiveInput(capture.recorder.activeInput());
      }, 100);
      if (testOnly) {
        void refreshInputs();
        capture.timer = setTimeout(cancel, 15_000);
        setPhase('testing');
        return;
      }
      capture.timer = setTimeout(() => void finish(capture), 58_000);
      setPhase('recording');
    } catch (error_) {
      if (recording.current !== capture) return;
      cancel();
      handleStartFailure(error_);
    }
  }

  async function install() {
    setPhase('installing');
    try {
      await api<Status>(PATH + '/install', { method: 'POST' });
      setPhase('idle');
    } catch (error_) {
      fail(error_, 'install_failed', failureMessage(error_));
    }
  }

  function toggleSettings() {
    setSettingsOpen(!settingsOpen);
    if (!settingsOpen) void refreshInputs();
  }

  function selectInput(deviceId: string) {
    setInput(deviceId);
    saveDeviceSetting(DICTATION_INPUT_KEY, deviceId);
    setActiveInput(undefined);
    setPermission('Not checked');
    setPeak(0);
  }

  return {
    phase,
    setupStatus,
    level,
    error,
    settingsOpen,
    cancel,
    install,
    toggleSettings,
    dictate: () => {
      if (phase === 'recording') void finish(recording.current!);
      else void start();
    },
    microphone: {
      phase,
      input,
      inputs,
      activeInput,
      permission,
      peak,
      onInputChange: selectInput,
      onTest: () => {
        if (phase === 'testing') cancel();
        else void start(true);
      },
    },
  };
}

export function NativeDictation({ controls, onText }: DictationProps) {
  const dictateButton = useDictationShortcut(controls);
  const capture = useNativeDictation(onText);
  return (
    <DictationControls
      fieldId={controls}
      button={dictateButton}
      phase={capture.phase}
      setupStatus={capture.setupStatus}
      level={capture.level}
      error={capture.error}
      settingsOpen={capture.settingsOpen}
      onDictate={capture.dictate}
      onCancel={capture.cancel}
      onInstall={() => void capture.install()}
      onToggleSettings={capture.toggleSettings}
    >
      {capture.settingsOpen ? <MicrophonePanel {...capture.microphone} /> : null}
    </DictationControls>
  );
}
