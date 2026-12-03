// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Read a pasted passage or a short file aloud in one screen.
 * Scope: An editable page-local draft, ready voices, and basic playback controls.
 * Does NOT belong: The Library, saved reading sessions, or installing voices.
 */
import { useMutation } from '@tanstack/react-query';
import { AudioLines, Pause, Play, Square } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router';
import { api } from '@/api/client';
import { useVoices } from '@/api/queries';
import type { components } from '@/api/schema.gen';
import { Button } from '@/components/ui/Button';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { DictationButton, insertDictation } from '@/components/ui/DictationButton';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { FilePicker } from '@/components/ui/FilePicker';
import { LargeFileWarning } from '@/components/ui/LargeFileWarning';
import { usePageTitle } from '@/components/ui/Layout';
import { FailureBanner, RecoverableError } from '@/components/ui/RecoverableError';
import type { PlaybackController, PlayerState } from '@/features/player/controller';
import { usePlayer } from '@/features/player/PlayerProvider';
import { VoicePicker } from '@/features/player/VoicePicker';
import { useVoicePreview, type PreviewState } from '@/features/voices/useVoicePreview';
import { reportError } from '@/lib/errorReports';
import { createSimplePlayback, SIMPLE_TTS_CHAR_LIMIT } from './simplePlayback';

const ACCEPT = '.txt,.md,.markdown,.pdf,.docx,.epub';
const CHAR_LIMIT = SIMPLE_TTS_CHAR_LIMIT.toLocaleString('en-US');

function isPlaying(status: PlayerState['status']): boolean {
  return status === 'playing' || status === 'loading';
}

function useSimplePlayback(reader: PlaybackController, stopPreview: () => void) {
  const [{ controller, start }] = useState(() => createSimplePlayback(new Audio()));
  const state = useSyncExternalStore(
    (listener) => controller.subscribe(listener),
    () => controller.getState(),
  );
  useEffect(() => {
    const unsubscribe = reader.subscribe(({ status }) => {
      if (isPlaying(status)) {
        controller.pause(false);
        stopPreview();
      }
    });
    return () => {
      unsubscribe();
      controller.unload();
    };
  }, [controller, reader, stopPreview]);
  return { controller, state, start };
}

function playbackStatus(state: PlayerState): string {
  if (state.autoplayBlocked) return 'Audio is ready. Select Resume to start.';
  switch (state.status) {
    case 'loading':
      return 'Preparing audio…';
    case 'playing':
      return 'Reading aloud';
    case 'paused':
      return 'Paused';
    case 'ended':
      return 'Finished reading';
    default:
      return '';
  }
}

function playLabel(state: PlayerState): string {
  switch (state.status) {
    case 'paused':
      return 'Resume';
    case 'ended':
      return 'Play again';
    case 'error':
      return 'Retry playback';
    default:
      return 'Play';
  }
}

function PlaybackControls({
  controller,
  state,
  ready,
  onPlay,
}: Readonly<{
  controller: PlaybackController;
  state: PlayerState;
  ready: boolean;
  onPlay: () => void;
}>) {
  const playing = state.status === 'playing';
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <Button
        variant="primary"
        className="max-sm:h-11"
        disabled={!ready || state.status === 'loading'}
        icon={
          playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />
        }
        onClick={playing ? () => controller.pause(false) : onPlay}
      >
        {playing ? 'Pause' : playLabel(state)}
      </Button>
      <Button
        className="max-sm:h-11"
        disabled={!state.document}
        icon={<Square size={15} aria-hidden="true" />}
        onClick={() => controller.unload()}
      >
        Stop
      </Button>
      <StatusRegion className="basis-full text-sm text-muted sm:basis-auto">
        {playbackStatus(state)}
      </StatusRegion>
    </div>
  );
}

const PREVIEW_LABEL: Record<PreviewState['status'], string> = {
  idle: 'Preview voice',
  loading: 'Cancel preview',
  playing: 'Stop preview',
};

export default function SimpleTtsPage() {
  usePageTitle('Simple TTS');
  const [text, setText] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const [fileName, setFileName] = useState('');
  const [selected, setSelected] = useState('');
  const { controller: reader, state: readerState } = usePlayer();
  const preview = useVoicePreview();
  const { controller, state, start } = useSimplePlayback(reader, preview.stop);
  const catalog = useVoices();
  const voices = catalog.data ?? [];
  const voice =
    voices.find((item) => item.available && item.id === selected) ??
    voices.find((item) => item.available && item.id === readerState.voiceId) ??
    voices.find((item) => item.available);
  const voiceId = voice?.id ?? '';
  const length = useMemo(() => Array.from(text.trim()).length, [text]);
  const tooLong = length > SIMPLE_TTS_CHAR_LIMIT;
  const audioError = state.error ?? preview.state.error;
  const openFile = useMutation({
    gcTime: 0,
    mutationFn: (file: File) =>
      api<components['schemas']['SimpleTtsText']>('/api/simple-tts/open', {
        method: 'POST',
        body: file,
        query: { filename: file.name },
      }),
    onSuccess: (opened, file) => {
      setText(opened.text);
      setFileName(file.name);
    },
  });

  function play() {
    preview.stop();
    if (isPlaying(reader.getState().status)) reader.pause();
    if (state.document) void controller.play();
    else {
      setSelected(voiceId);
      void start(text, voiceId);
    }
  }

  function previewVoice() {
    if (preview.state.status !== 'idle') {
      preview.stop();
      return;
    }
    if (isPlaying(reader.getState().status)) reader.pause();
    controller.pause(false);
    void preview.play(voiceId, '');
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-4 sm:px-8 sm:py-8">
      <header className="mb-4 sm:mb-6">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">Simple TTS</h1>
        <p className="mt-1.5 text-sm text-muted">Read aloud without adding to your Library.</p>
      </header>
      <div className="space-y-4 rounded-[var(--radius-xl)] border border-line bg-surface-2 p-4 sm:space-y-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <FilePicker
            label="Open file"
            accept={ACCEPT}
            disabled={openFile.isPending}
            onChange={(event) => {
              const field = event.currentTarget;
              const file = field.files?.[0];
              field.value = '';
              if (!file) return;
              controller.unload();
              openFile.mutate(file);
            }}
          />
          <StatusRegion className="min-w-0 text-sm wrap-anywhere text-muted">
            {openFile.isPending ? 'Opening file…' : fileName}
          </StatusRegion>
          <p className="w-full text-[13px] text-muted">
            TXT, Markdown, text-based PDF, DOCX or EPUB
          </p>
        </div>
        <LargeFileWarning bytes={openFile.variables?.size} />
        {openFile.error ? (
          <FailureBanner error={openFile.error} title="Couldn’t open this file" />
        ) : null}
        <Field
          label="Text to read"
          hint={
            <span className="tabular-nums">
              {length.toLocaleString()} / {CHAR_LIMIT} characters
            </span>
          }
          error={
            tooLong
              ? 'Use the Library to read passages longer than ' + CHAR_LIMIT + ' characters.'
              : undefined
          }
        >
          {({ id, describedBy, invalid }) => (
            <>
              {openFile.isPending ? null : (
                <DictationButton
                  controls={id}
                  onText={(passage) => {
                    controller.unload();
                    openFile.reset();
                    const { text: next, caret } = insertDictation(field.current!, passage);
                    setText(next);
                    requestAnimationFrame(() => {
                      if (field.current?.value === next)
                        field.current.setSelectionRange(caret, caret);
                    });
                  }}
                />
              )}
              <Textarea
                ref={field}
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                className="min-h-28 resize-y text-base sm:min-h-60 sm:text-sm"
                placeholder="Paste or type text here"
                value={text}
                disabled={openFile.isPending}
                onChange={(event) => {
                  controller.unload();
                  openFile.reset();
                  setText(event.target.value);
                }}
              />
            </>
          )}
        </Field>
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
          <Field label="Voice" className="max-w-xs min-w-0 flex-[1_1_9rem]">
            {({ id }) =>
              voices.length > 0 ? (
                <VoicePicker
                  voices={voices}
                  value={voiceId}
                  triggerId={id}
                  triggerClassName="h-11 w-full justify-start border border-line-strong bg-surface text-text shadow-soft"
                  onChange={(id) => {
                    preview.stop();
                    controller.unload();
                    setSelected(id);
                  }}
                />
              ) : (
                <Input
                  id={id}
                  disabled
                  value={catalog.isPending ? 'Loading voices…' : 'No voices ready'}
                />
              )
            }
          </Field>
          <Button
            className="max-sm:h-11"
            disabled={!voice}
            icon={<AudioLines size={16} aria-hidden="true" />}
            onClick={previewVoice}
          >
            {PREVIEW_LABEL[preview.state.status]}
          </Button>
          <PlaybackControls
            controller={controller}
            state={state}
            ready={Boolean(voice) && length > 0 && !tooLong && !openFile.isPending}
            onPlay={play}
          />
        </div>
        {catalog.isError ? (
          <RecoverableError
            title="Couldn’t load voices"
            report={reportError(catalog.error, 'query')}
          >
            <Button size="sm" onClick={() => void catalog.refetch()}>
              Retry
            </Button>
          </RecoverableError>
        ) : null}
        {catalog.isSuccess && !voice ? (
          <Banner title="No voices are ready to read">
            <Link to="/settings#engines" className="font-medium text-accent underline">
              Open Engines &amp; models
            </Link>
          </Banner>
        ) : null}
        {audioError ? (
          <RecoverableError
            title="Couldn’t play audio"
            report={reportError(audioError, 'runtime', 'playback_failed')}
          >
            {audioError.message}
          </RecoverableError>
        ) : null}
      </div>
    </div>
  );
}
