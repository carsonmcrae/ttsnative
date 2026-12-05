// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Dictate into an editable text field using on-device speech recognition.
 * Scope: Browser capability checks, language setup, recognition lifecycle, and final text delivery.
 * Does NOT belong: Model servers, cloud recognition, or saving drafts.
 */
import { Mic, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { reportError, type ErrorReport } from '@/lib/errorReports';
import { isDesktop } from '@/lib/desktop';
import { Button } from './Button';
import { Banner } from './Feedback';
import { NativeDictation, type DictationProps } from './NativeDictation';

interface LocalRecognition extends EventTarget {
  processLocally: boolean;
  lang: string;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
}

type Options = { langs: string[]; processLocally: true };
type RecognitionClass = {
  new (): LocalRecognition;
  available?: (options: Options) => Promise<string>;
  install?: (options: Options) => Promise<boolean>;
};
type SupportedRecognition = RecognitionClass & Required<Pick<RecognitionClass, 'available'>>;
type Phase = 'idle' | 'checking' | 'install' | 'listening';

const dictationLabels: Record<Phase, string> = {
  idle: 'Dictate',
  checking: 'Dictate',
  install: 'Install dictation language',
  listening: 'Stop dictation',
};

async function recognitionStatus(
  Recognition: SupportedRecognition,
  options: Options,
  phase: Phase,
) {
  if (phase === 'install')
    return (await Recognition.install?.(options)) ? 'available' : 'unavailable';
  return Recognition.available(options);
}

export function appendDictation(text: string, passage: string) {
  return text + (text && !/\s$/.test(text) ? ' ' : '') + passage;
}

export function insertDictation(field: HTMLTextAreaElement, passage: string) {
  const before = field.value.slice(0, field.selectionStart);
  const after = field.value.slice(field.selectionEnd);
  const prefix = appendDictation(before, passage);
  return {
    text: prefix + (/^[\p{L}\p{N}]/u.test(after) ? ' ' : '') + after,
    caret: prefix.length,
  };
}

export function DictationButton(props: DictationProps) {
  const [useInstalled, setUseInstalled] = useState(isDesktop);
  if (useInstalled) return <NativeDictation {...props} />;
  return <BrowserDictation {...props} useInstalled={() => setUseInstalled(true)} />;
}

function BrowserDictation({
  controls,
  onText,
  useInstalled,
}: DictationProps & Readonly<{ useInstalled: () => void }>) {
  const runtime = (globalThis as typeof globalThis & { SpeechRecognition?: RecognitionClass })
    .SpeechRecognition;
  const Recognition = runtime?.available ? (runtime as SupportedRecognition) : undefined;
  const session = useRef<LocalRecognition | null>(null);
  const receive = useRef(onText);
  const [phase, setPhase] = useState<Phase>('idle');
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState<{
    code: string;
    report: ErrorReport | false;
    message: string;
  }>();
  const [language, setLanguage] = useState(() => navigator.language);
  function fail(code: string, message: string, reportable = true) {
    setFailure({
      code,
      report: reportable && reportError(new Error(message), 'dictation', code),
      message,
    });
  }
  useEffect(() => {
    receive.current = onText;
  }, [onText]);
  useEffect(
    () => () => {
      const recognition = session.current;
      session.current = null;
      recognition?.abort();
    },
    [],
  );

  function offerLanguagePack(status: string, Recognition: SupportedRecognition) {
    session.current = null;
    const needsPack = status === 'downloadable' || status === 'downloading';
    if (needsPack && Recognition.install) {
      setPhase('install');
      setMessage('Dictation needs a browser language pack.');
    } else {
      setPhase('idle');
      fail(
        'local_language_unavailable',
        'On-device dictation is unavailable for this language.',
        false,
      );
    }
  }

  async function dictate(Recognition: SupportedRecognition) {
    setFailure(undefined);
    let recognition: LocalRecognition;
    try {
      recognition = new Recognition();
    } catch {
      fail('recognizer_start', 'Couldn’t open the local recognizer. Refresh the page and retry.');
      return;
    }
    if (!('processLocally' in recognition)) {
      fail('local_unsupported', 'On-device dictation is unavailable in this browser.', false);
      return;
    }
    const options: Options = { langs: [language], processLocally: true };
    session.current = recognition;
    setPhase('checking');
    setMessage('');
    try {
      const status = await recognitionStatus(Recognition, options, phase);
      if (session.current !== recognition) return;
      if (status !== 'available') {
        offerLanguagePack(status, Recognition);
        return;
      }
      recognition.processLocally = true;
      recognition.lang = options.langs[0]!;
      recognition.continuous = true;
      recognition.addEventListener('result', (event) => {
        if (session.current !== recognition) return;
        const { resultIndex, results } = event as Event & {
          resultIndex: number;
          results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
        };
        const passage = Array.from(results)
          .slice(resultIndex)
          .filter((result) => result.isFinal)
          .map((result) => result[0].transcript.trim())
          .filter(Boolean)
          .join(' ');
        if (passage) receive.current(passage);
      });
      recognition.addEventListener('error', (event) => {
        if (session.current !== recognition) return;
        const reason = (event as Event & { error?: string }).error;
        const guidance = [
          'aborted',
          'audio-capture',
          'language-not-supported',
          'no-speech',
          'not-allowed',
          'service-not-allowed',
        ].some((code) => code === reason);
        fail(
          'recognition_failed',
          'Dictation stopped. Check microphone permissions and your language pack.',
          !guidance,
        );
      });
      recognition.addEventListener('end', () => {
        if (session.current !== recognition) return;
        session.current = null;
        setPhase('idle');
      });
      recognition.start();
      setPhase('listening');
    } catch (error) {
      if (session.current !== recognition) return;
      session.current = null;
      setPhase('idle');
      const denied =
        error instanceof DOMException &&
        ['NotAllowedError', 'SecurityError', 'NotSupportedError'].includes(error.name);
      fail(
        'recognizer_start',
        'Couldn’t start local dictation. Check browser support and microphone permissions.',
        !denied,
      );
    }
  }

  const phaseMessage = phase === 'listening' ? 'Listening on this device…' : '';
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        aria-controls={controls}
        icon={phase === 'listening' ? <Square size={15} /> : <Mic size={15} />}
        loading={phase === 'checking'}
        onClick={() => {
          if (phase === 'listening') session.current?.stop();
          else if (Recognition) void dictate(Recognition);
          else fail('local_unsupported', 'On-device dictation is unavailable here.', false);
        }}
      >
        {dictationLabels[phase]}
      </Button>
      <output className="text-sm text-muted">
        {Recognition ? message || phaseMessage : 'On-device dictation is unavailable here.'}
      </output>
      {failure ? (
        <div className="w-full">
          <Banner tone="error" report={failure.report}>
            <p>{failure.message}</p>
            <p>
              Allow microphone access in your browser and system privacy settings, then click
              Dictate to retry.
            </p>
            {onThisComputer() ? (
              <Button size="sm" onClick={useInstalled}>
                Use offline host dictation
              </Button>
            ) : null}
            {failure.code === 'local_language_unavailable' && language !== 'en-US' ? (
              <Button
                size="sm"
                onClick={() => {
                  setLanguage('en-US');
                  setFailure(undefined);
                }}
              >
                Use English (US)
              </Button>
            ) : null}
          </Banner>
        </div>
      ) : null}
    </div>
  );
}
