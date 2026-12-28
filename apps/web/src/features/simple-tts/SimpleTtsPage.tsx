// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Read a pasted passage or a short file aloud in one screen.
 * Scope: An editable page-local draft, ready voices, and basic playback controls.
 * Does NOT belong: The Library, saved reading sessions, or installing voices.
 */
import { SpeechWait } from '@/features/engines/Startup';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AudioLines, Pause, Play, Square } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router';
import { api } from '@/api/client';
import { keys, useVoices } from '@/api/queries';
import type { components } from '@/api/schema.gen';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { DictationButton, insertDictation } from '@/components/ui/DictationButton';
import { StatusRegion } from '@/components/ui/Feedback';
import { FilePicker } from '@/components/ui/FilePicker';
import { LargeFileWarning } from '@/components/ui/LargeFileWarning';
import { usePageTitle } from '@/components/ui/Layout';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { NarrationChannel } from '@/features/mixer/NarrationChannel';
import type { PlaybackController, PlayerState } from '@/features/player/controller';
import { PassageTake, PlaybackProblem, VoiceAvailability } from './PlaybackFeedback';
import { usePlayer } from '@/features/player/PlayerProvider';
import { ClipPosition } from '@/features/player/PlayerParts';
import { VoicePicker } from '@/features/player/VoicePicker';
import { useVoicePreview, type PreviewState } from '@/features/voices/useVoicePreview';
import { createSimplePlayback, SIMPLE_TTS_CHAR_LIMIT, textFromPosition } from './simplePlayback';

const ACCEPT = '.txt,.md,.markdown,.pdf,.docx,.epub';
const CHAR_LIMIT = SIMPLE_TTS_CHAR_LIMIT.toLocaleString('en-US');

function isPlaying(status: PlayerState['status']): boolean {
  return status === 'playing' || status === 'loading';
}

function pauseReaders(reader: PlaybackController, simple: PlaybackController) {
  if (isPlaying(reader.getState().status)) reader.pause();
  simple.pause(false);
}

function useSimplePlayback(reader: PlaybackController, stopPreview: () => void, volume: number) {
  const [{ controller, start, retake, takeAt, passageAt }] = useState(() =>
    createSimplePlayback(new Audio()),
  );
  const state = useSyncExternalStore(
    (listener) => controller.subscribe(listener),
    () => controller.getState(),
  );
  useEffect(() => {
    controller.setVolume(volume);
  }, [controller, volume]);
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
  return {
    controller,
    state,
    start,
    retake,
    take: takeAt(state.segmentIndex),
    passage: passageAt(state.segmentIndex),
  };
}

function playbackStatus(state: PlayerState): string {
  if (state.autoplayBlocked) return 'Audio is ready. Select Resume to start.';
  switch (state.status) {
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
  passage,
}: Readonly<{
  controller: PlaybackController;
  state: PlayerState;
  ready: boolean;
  onPlay: () => void;
  passage: string | undefined;
}>) {
  const playing = state.status === 'playing';
  return (
    <div className="flex w-full min-w-0 flex-wrap items-center gap-2.5">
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
      <div className="w-full min-w-0 sm:ml-auto sm:w-56">
        <NarrationChannel />
      </div>
      {state.document && state.duration > 0 ? (
        <div className="grid w-full gap-1">
          <p className="line-clamp-2 text-sm text-muted">
            {`Passage ${state.segmentIndex + 1} of ${state.document.segmentCount}`}
            {': '}
            {passage}
          </p>
          <ClipPosition
            currentTime={state.currentTime}
            duration={state.duration}
            onSeek={(seconds) => controller.seekTime(seconds)}
          />
          {state.document.segmentCount > 1 ? (
            <label className="flex items-center gap-2 text-sm">
              Passage
              <Select
                value={state.segmentIndex}
                onChange={(event) => void controller.seek(Number(event.currentTarget.value))}
              >
                {Array.from({ length: state.document.segmentCount }, (_, index) => (
                  <option key={index} value={index}>
                    {index + 1} of {state.document?.segmentCount}
                  </option>
                ))}
              </Select>
            </label>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const PREVIEW_LABEL: Record<PreviewState['status'], string> = {
  idle: 'Preview voice',
  loading: 'Cancel preview',
  playing: 'Stop preview',
};

function SaveAudio({
  ready,
  voiceId,
  passage,
}: Readonly<{ ready: boolean; voiceId: string; passage: () => string }>) {
  const cache = useQueryClient();
  const save = useMutation({
    mutationFn: (text: string) =>
      api<components['schemas']['JobOut']>('/api/simple-tts/export', {
        method: 'POST',
        json: { text },
        query: { voiceId },
      }),
    onSuccess: () => void cache.invalidateQueries({ queryKey: keys.documents }),
  });
  if (!onThisComputer()) return null;
  return (
    <div className="space-y-2">
      <Button disabled={!ready} loading={save.isPending} onClick={() => save.mutate(passage())}>
        Save as WAV
      </Button>
      <p className="text-xs text-muted">
        Saves a text copy in your Library and queues the audio in Exports.
      </p>
      {save.isSuccess ? (
        <StatusRegion>
          Audio queued.{' '}
          <Link to="/exports" className="underline">
            Open Exports
          </Link>
        </StatusRegion>
      ) : null}
      {save.error ? <FailureBanner error={save.error} /> : null}
    </div>
  );
}

function OpenPassage({
  name,
  busy,
  bytes,
  error,
  onOpen,
  retry,
}: Readonly<{
  name: string;
  busy: boolean;
  bytes: number | undefined;
  error: unknown;
  onOpen: (file: File) => void;
  retry: () => void;
}>) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <FilePicker
          label="Open file"
          accept={ACCEPT}
          disabled={busy}
          onChange={(event) => {
            const field = event.currentTarget;
            const file = field.files?.[0];
            field.value = '';
            if (file) onOpen(file);
          }}
        />
        <StatusRegion className="min-w-0 text-sm wrap-anywhere text-muted">
          {busy ? 'Opening file…' : name}
        </StatusRegion>
        <p className="w-full text-[13px] text-muted">TXT, Markdown, text-based PDF, DOCX or EPUB</p>
      </div>
      <LargeFileWarning bytes={bytes} />
      {error ? (
        <FailureBanner
          error={error}
          title="Couldn’t open this file"
          action={
            <Button size="sm" onClick={retry}>
              Retry
            </Button>
          }
        />
      ) : null}
    </>
  );
}

function StartPosition({
  value,
  onChange,
}: Readonly<{ value: string; onChange: (value: string) => void }>) {
  return (
    <Field label="Start reading from">
      {({ id }) => (
        <Select id={id} value={value} onChange={(event) => onChange(event.currentTarget.value)}>
          <option value="beginning">Beginning</option>
          <option value="cursor">Cursor</option>
          <option value="sentence">Current sentence</option>
        </Select>
      )}
    </Field>
  );
}

export default function SimpleTtsPage() {
  usePageTitle('Simple TTS');
  const [text, setText] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const [fileName, setFileName] = useState('');
  const [selected, setSelected] = useState('');
  const [startAt, setStartAt] = useState('beginning');
  const { controller: reader, state: readerState } = usePlayer();
  const preview = useVoicePreview(readerState.volume);
  const { controller, state, start, retake, take, passage } = useSimplePlayback(
    reader,
    preview.stop,
    readerState.volume,
  );
  const catalog = useVoices();
  const voices = catalog.data ?? [];
  const voice =
    voices.find((item) => item.available && item.id === selected) ??
    voices.find((item) => item.available && item.id === readerState.voiceId) ??
    voices.find((item) => item.available);
  const voiceId = voice?.id ?? '';
  const length = useMemo(() => Array.from(text.trim()).length, [text]);
  const tooLong = length > SIMPLE_TTS_CHAR_LIMIT;
  function selectedPassage() {
    const cursor = field.current?.selectionStart;
    return startAt === 'beginning' ? text : textFromPosition(text, cursor, startAt === 'sentence');
  }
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
      void start(selectedPassage(), voiceId, voice?.engineId);
    }
  }

  function previewVoice() {
    if (preview.state.status !== 'idle') {
      preview.stop();
      return;
    }
    pauseReaders(reader, controller);
    void preview.play(voiceId, '');
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-4 sm:px-8 sm:py-8">
      <header className="mb-4 sm:mb-6">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">Simple TTS</h1>
        <p className="mt-1.5 text-sm text-muted">Read aloud without adding to your Library.</p>
      </header>
      <div className="space-y-4 rounded-[var(--radius-xl)] border border-line bg-surface-2 p-4 sm:space-y-5 sm:p-6">
        <OpenPassage
          name={fileName}
          busy={openFile.isPending}
          bytes={openFile.variables?.size}
          error={openFile.error}
          retry={() => openFile.mutate(openFile.variables!)}
          onOpen={(file) => {
            controller.unload();
            openFile.mutate(file);
          }}
        />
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
          <StartPosition
            value={startAt}
            onChange={(position) => {
              controller.unload();
              setStartAt(position);
            }}
          />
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
          {state.status === 'loading' || preview.state.status === 'loading' ? (
            <SpeechWait engineId={voice?.engineId} />
          ) : null}
          <PlaybackControls
            controller={controller}
            state={state}
            ready={Boolean(voice) && length > 0 && !tooLong && !openFile.isPending}
            onPlay={play}
            passage={passage}
          />
          <PassageTake
            engineId={voice?.engineId}
            state={state}
            take={take}
            onRetake={() => {
              preview.stop();
              pauseReaders(reader, controller);
              retake();
            }}
          />
        </div>
        <VoiceAvailability catalog={catalog} available={Boolean(voice)} />
        <PlaybackProblem
          state={state}
          preview={preview.state}
          play={play}
          previewVoice={previewVoice}
        />
        <SaveAudio
          ready={Boolean(voice) && length > 0 && !tooLong && !openFile.isPending}
          voiceId={voiceId}
          passage={selectedPassage}
        />
      </div>
    </div>
  );
}
