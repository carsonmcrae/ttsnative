// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: The compact controls and page preferences for immersive reading.
 * Scope: Reveals existing Reader actions, and edits the appearance of the same reading text.
 * Does NOT belong: Player commands, maintaining scroll position, or reading document data.
 */
import {
  AudioLines,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  ListTree,
  Maximize2,
  PanelTop,
  Type,
  Minimize2,
  Pause,
  Play,
  Search,
} from 'lucide-react';
import { useId, type RefObject } from 'react';
import type { DocumentDetail, SectionOut } from '@/api/types';
import { ErrorStrip } from '@/features/player/PlayerParts';
import type { useReaderPosition } from './useReaderPosition';
import { Button, IconButton } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Select } from '@/components/ui/Field';
import { READING_CHOICES, type ReadingText } from '@/lib/readingText';
import {
  PAGE_OPTIONS,
  useReaderFullscreen,
  type useImmersiveMode,
  type useImmersivePage,
} from './useImmersiveReading';

type Mode = ReturnType<typeof useImmersiveMode>['mode'];
type Page = ReturnType<typeof useImmersivePage>;

export function ImmersiveHeader({
  doc,
  playback,
  mode,
  trigger,
  previous,
  next,
  onJump,
  onPlay,
  onContents,
  onSearch,
  onPreferences,
}: Readonly<{
  doc: DocumentDetail;
  playback: ReturnType<typeof useReaderPosition>;
  mode: Mode;
  trigger: RefObject<HTMLButtonElement | null>;
  previous: SectionOut | undefined;
  next: SectionOut | undefined;
  onJump: (index: number, section: number) => void;
  onPlay: () => void;
  onContents: () => void;
  onSearch: () => void;
  onPreferences: () => void;
}>) {
  if (!mode.active) return null;
  const { activeIndex, state } = playback;
  const listened =
    activeIndex === null
      ? (doc.progress?.percent ?? 0)
      : ((activeIndex + (state.duration > 0 ? state.currentTime / state.duration : 0)) * 100) /
        Math.max(doc.segmentCount, 1);

  const jump = (section: SectionOut | undefined) => {
    if (section) onJump(section.startSegment, section.index);
  };
  return (
    <>
      <ImmersiveControls
        mode={mode}
        trigger={trigger}
        playing={playback.playingThis}
        progress={Math.round(Math.min(100, listened))}
        hasPrevious={Boolean(previous)}
        hasNext={Boolean(next)}
        onPlay={onPlay}
        onPrevious={() => jump(previous)}
        onNext={() => jump(next)}
        onContents={onContents}
        onSearch={onSearch}
        onPreferences={onPreferences}
      />
      {playback.isLoaded && state.status === 'error' && !mode.playerOpen ? (
        <ErrorStrip error={state.error} onRetry={onPlay} />
      ) : null}
      <h1 className="immersive-book-title">{doc.title}</h1>
    </>
  );
}

interface ReaderActions {
  playing: boolean;
  progress: number;
  hasPrevious: boolean;
  hasNext: boolean;
  onPlay: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onContents: () => void;
  onPreferences: () => void;
}

function PrimaryControls({
  playing,
  hasPrevious,
  hasNext,
  onPlay,
  onPrevious,
  onNext,
  onContents,
  onPreferences,
}: Readonly<Omit<ReaderActions, 'progress'>>) {
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-px sm:gap-2">
      <div className="flex items-center gap-px" role="group" aria-label="Narration and chapters">
        <IconButton
          label="Previous section"
          icon={<ChevronLeft size={20} aria-hidden="true" />}
          className="size-[44px]"
          disabled={!hasPrevious}
          onClick={onPrevious}
        />
        <IconButton
          label={playing ? 'Pause' : 'Play'}
          icon={
            playing ? <Pause size={19} aria-hidden="true" /> : <Play size={19} aria-hidden="true" />
          }
          variant="primary"
          className="size-[44px]"
          onClick={onPlay}
        />
        <IconButton
          label="Next section"
          icon={<ChevronRight size={20} aria-hidden="true" />}
          className="size-[44px]"
          disabled={!hasNext}
          onClick={onNext}
        />
      </div>
      <div className="flex items-center gap-px" role="group" aria-label="Book tools">
        <IconButton
          label="Contents"
          icon={<ListTree size={19} aria-hidden="true" />}
          className="size-[44px]"
          onClick={onContents}
        />
        <IconButton
          label="Reading preferences"
          icon={<Type size={19} aria-hidden="true" />}
          className="size-[44px]"
          onClick={onPreferences}
        />
      </div>
    </div>
  );
}

function ReadingProgress({ progress }: Readonly<Pick<ReaderActions, 'progress'>>) {
  return (
    <div className="flex items-center gap-2 py-1">
      <progress
        aria-label="Listening progress"
        aria-valuetext={`${progress}% listened`}
        className="immersive-progress min-w-0 flex-1"
        value={progress}
        max={100}
      />
      <span
        aria-hidden="true"
        className="hidden text-xs text-muted tabular-nums min-[460px]:inline"
      >
        {progress}%
      </span>
    </div>
  );
}

function ImmersiveControls({
  mode,
  trigger,
  onSearch,
  ...actions
}: Readonly<
  ReaderActions & {
    mode: Mode;
    trigger: RefObject<HTMLButtonElement | null>;
    onSearch: () => void;
  }
>) {
  const id = useId();
  const fullscreen = useReaderFullscreen();
  const closeMode = () => {
    if (fullscreen.active) void fullscreen.toggle();
    mode.switchMode(false);
  };

  return (
    <div className="pointer-events-none sticky top-0 z-20 mx-auto max-w-4xl pt-2 pb-2">
      <div className={mode.toolbarVisible ? 'immersive-toolbar' : 'flex justify-end'}>
        <div className="flex items-center gap-px">
          {mode.toolbarVisible ? <PrimaryControls {...actions} /> : null}
          <div className="pointer-events-auto relative">
            <Button
              ref={trigger}
              aria-expanded={mode.controlsOpen}
              aria-controls={id}
              title="Reading controls"
              className="min-h-[44px] min-w-[44px] gap-1.5 rounded-full bg-bg px-2.5 text-xs text-muted shadow-none"
              icon={
                mode.toolbarVisible ? (
                  <Ellipsis size={19} aria-hidden="true" />
                ) : (
                  <ChevronDown size={16} aria-hidden="true" />
                )
              }
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => mode.setControlsOpen(!mode.controlsOpen)}
            >
              <span className={mode.toolbarVisible ? 'sr-only' : undefined}>Reading controls</span>
            </Button>
            <div
              id={id}
              hidden={!mode.controlsOpen}
              role="group"
              aria-label="Reader actions"
              className="absolute right-0 z-10 mt-2 max-h-[60dvh] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-[var(--radius-lg)] border border-line bg-surface p-2 shadow-raised"
            >
              {!mode.toolbarVisible ? (
                <div className="mb-1 border-b border-line pb-1">
                  <PrimaryControls {...actions} />
                  <ReadingProgress progress={actions.progress} />
                </div>
              ) : null}
              <div className="grid gap-0.5">
                <Button
                  variant="ghost"
                  className="min-h-11 justify-start px-2"
                  icon={<Search size={17} aria-hidden="true" />}
                  onClick={onSearch}
                >
                  Find in book
                </Button>
                <Button
                  variant="ghost"
                  className="min-h-11 justify-start px-2"
                  icon={<AudioLines size={17} aria-hidden="true" />}
                  onClick={() => mode.setPlayerOpen(!mode.playerOpen)}
                >
                  {mode.playerOpen ? 'Hide audio player' : 'Show audio player'}
                </Button>
                <Button
                  variant="ghost"
                  className="min-h-11 justify-start px-2"
                  icon={<PanelTop size={17} aria-hidden="true" />}
                  onClick={mode.toggleToolbar}
                >
                  {mode.toolbarVisible ? 'Hide reading toolbar' : 'Show reading toolbar'}
                </Button>
                {fullscreen.supported ? (
                  <Button
                    variant="ghost"
                    className="min-h-11 justify-start px-2"
                    icon={<Maximize2 size={17} aria-hidden="true" />}
                    onClick={() => void fullscreen.toggle()}
                  >
                    {fullscreen.active ? 'Exit fullscreen' : 'Enter fullscreen'}
                  </Button>
                ) : null}
                {fullscreen.failed ? (
                  <p role="status" className="px-2 text-sm text-muted">
                    Fullscreen is unavailable in this window.
                  </p>
                ) : null}
                <Button
                  variant="ghost"
                  className="min-h-11 justify-start px-2"
                  icon={<Minimize2 size={17} aria-hidden="true" />}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={closeMode}
                >
                  Exit immersive reading mode
                </Button>
              </div>
            </div>
          </div>
        </div>
        {mode.toolbarVisible ? <ReadingProgress progress={actions.progress} /> : null}
      </div>
    </div>
  );
}

function ReadingSelect<T extends string>({
  label,
  value,
  choices,
  onChange,
}: Readonly<{
  label: string;
  value: T;
  choices: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}>) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
      {label}
      <Select
        className="min-h-11 w-full"
        value={value}
        onChange={(event) => {
          const option = choices.find((item) => item.value === event.target.value);
          if (option) onChange(option.value);
        }}
      >
        {choices.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    </label>
  );
}

const choices = <T extends string>(options: Record<T, string>) =>
  (Object.keys(options) as T[]).map((value) => ({ value, label: options[value] }));

export function ImmersivePreferences({
  open,
  onOpenChange,
  page,
  text,
  onText,
  indent,
  onIndent,
}: Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  page: Page;
  text: ReadingText;
  onText: (change: Partial<ReadingText>) => void;
  indent: boolean;
  onIndent: (enabled: boolean) => void;
}>) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Reading preferences">
      <div className="grid gap-4 sm:grid-cols-2">
        <ReadingSelect
          label="Reading appearance"
          value={page.appearance}
          choices={choices(PAGE_OPTIONS.appearance)}
          onChange={page.setAppearance}
        />
        <ReadingSelect
          label="Text width"
          value={page.width}
          choices={choices(PAGE_OPTIONS.width)}
          onChange={page.setWidth}
        />
        <ReadingSelect
          label="Text size"
          value={text.size}
          choices={READING_CHOICES.size}
          onChange={(size) => onText({ size })}
        />
        <ReadingSelect
          label="Typeface"
          value={text.typeface}
          choices={READING_CHOICES.typeface}
          onChange={(typeface) => onText({ typeface })}
        />
        <ReadingSelect
          label="Line spacing"
          value={text.spacing}
          choices={READING_CHOICES.spacing}
          onChange={(spacing) => onText({ spacing })}
        />
        <ReadingSelect
          label="Paragraph spacing"
          value={page.paragraphs}
          choices={choices(PAGE_OPTIONS.paragraphs)}
          onChange={page.setParagraphs}
        />
        <ReadingSelect
          label="Letter and word spacing"
          value={text.letters}
          choices={READING_CHOICES.letters}
          onChange={(letters) => onText({ letters })}
        />
        <ReadingSelect
          label="Playback highlighting"
          value={text.highlight}
          choices={READING_CHOICES.highlight}
          onChange={(highlight) => onText({ highlight })}
        />
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={indent}
            onChange={(event) => onIndent(event.target.checked)}
          />
          Indent paragraphs in this book
        </label>
      </div>
    </Dialog>
  );
}
