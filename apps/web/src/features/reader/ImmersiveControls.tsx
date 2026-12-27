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
  Minus,
  PanelTop,
  Plus,
  Type,
  Minimize2,
  Pause,
  Play,
  Search,
} from 'lucide-react';
import { useEffect, useId, useRef, type MouseEvent, type RefObject } from 'react';
import { useNavigate } from 'react-router';
import type { DocumentDetail, SectionOut } from '@/api/types';
import { ErrorStrip } from '@/features/player/PlayerParts';
import type { useReaderPosition } from './useReaderPosition';
import { BrandHomeLink } from '@/components/ui/BrandHomeLink';
import { Button, IconButton } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { READING_TEXT_OPTIONS } from '@/lib/readingText';
import { THEME_LABELS, useTheme } from '@/lib/theme';
import { BookAppearanceSettings, ParagraphIndentation } from './BookAppearanceSettings';
import { AppearanceSelect } from './ReadingAppearanceFields';
import type { useImmersiveMode } from './useImmersiveReading';
import type { ReaderAppearance } from './useReaderAppearance';

type Mode = ReturnType<typeof useImmersiveMode>['mode'];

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
  const passageProgress = state.duration > 0 ? state.currentTime / state.duration : 0;
  const listened =
    activeIndex === null
      ? (doc.progress?.percent ?? 0)
      : ((activeIndex + passageProgress) * 100) / Math.max(doc.segmentCount, 1);

  const jump = (section: SectionOut) => onJump(section.startSegment, section.index);
  return (
    <>
      <ImmersiveControls
        mode={mode}
        trigger={trigger}
        playing={playback.playingThis}
        progress={Math.round(Math.min(100, listened))}
        onPlay={onPlay}
        onPrevious={previous && (() => jump(previous))}
        onNext={next && (() => jump(next))}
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
  onPlay: () => void;
  onPrevious: (() => void) | undefined;
  onNext: (() => void) | undefined;
  onContents: () => void;
  onPreferences: () => void;
}

function PrimaryControls({
  playing,
  onPlay,
  onPrevious,
  onNext,
  onContents,
  onPreferences,
}: Readonly<Omit<ReaderActions, 'progress'>>) {
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-px sm:gap-2">
      <fieldset className="flex min-w-0 items-center gap-px" aria-label="Narration and chapters">
        <IconButton
          label="Previous section"
          icon={<ChevronLeft size={20} aria-hidden="true" />}
          className="size-[44px]"
          disabled={!onPrevious}
          onClick={onPrevious}
        />
        <IconButton
          label={playing ? 'Pause' : 'Play'}
          data-interface-sound={playing ? 'pause' : 'play'}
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
          disabled={!onNext}
          onClick={onNext}
        />
      </fieldset>
      <fieldset className="flex min-w-0 items-center gap-px" aria-label="Book tools">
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
      </fieldset>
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

function ReadingZoom({ zoom }: Readonly<Pick<Mode, 'zoom'>>) {
  const level = useId();
  return (
    <fieldset
      aria-label="Reading zoom"
      aria-describedby={level}
      className="mb-1 flex min-w-0 items-center gap-px border-b border-line px-1 pb-1"
    >
      <span className="min-w-0 flex-1 text-sm font-medium">Reading zoom</span>
      <IconButton
        label="Zoom out"
        icon={<Minus size={18} aria-hidden="true" />}
        className="size-[44px]"
        disabled={zoom.lower === undefined}
        onClick={() => zoom.resizePage(zoom.lower)}
      />
      <Button
        aria-label="Reset reading zoom"
        title="Reset reading zoom"
        variant="ghost"
        className="min-h-[44px] min-w-[44px] px-2 tabular-nums"
        onClick={zoom.reset}
      >
        <span id={level} aria-live="polite">
          {zoom.level}%
        </span>
      </Button>
      <IconButton
        label="Zoom in"
        icon={<Plus size={18} aria-hidden="true" />}
        className="size-[44px]"
        disabled={zoom.higher === undefined}
        onClick={() => zoom.resizePage(zoom.higher)}
      />
    </fieldset>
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
  const actionsRoot = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { controlsOpen, fullscreen, setControlsOpen } = mode;

  useEffect(() => {
    if (!controlsOpen) return;
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !actionsRoot.current?.contains(event.target))
        setControlsOpen(false);
    };
    document.addEventListener('pointerdown', dismissOutside, true);
    return () => document.removeEventListener('pointerdown', dismissOutside, true);
  }, [controlsOpen, setControlsOpen]);

  const closeMode = async () => {
    if (await fullscreen.exit()) mode.switchMode(false);
  };

  const openHome = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      !document.fullscreenElement ||
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;
    event.preventDefault();
    void fullscreen.exit().then((exited) => {
      if (exited) void navigate('/library');
      else setControlsOpen(true);
    });
  };

  return (
    <div className="pointer-events-none sticky top-0 z-20 mx-auto max-w-4xl pt-2 pb-2">
      <div className={mode.toolbarVisible ? 'immersive-toolbar' : 'flex justify-end'}>
        <div className="relative flex items-center gap-px">
          {mode.toolbarVisible ? (
            <>
              <BrandHomeLink
                iconOnly
                className="min-[1120px]:absolute min-[1120px]:right-full min-[1120px]:mr-2"
                onClick={openHome}
              />
              <PrimaryControls {...actions} />
            </>
          ) : null}
          <div ref={actionsRoot} className="pointer-events-auto relative">
            <Button
              ref={trigger}
              aria-expanded={mode.controlsOpen}
              aria-controls={id}
              title="Reading controls"
              variant={mode.toolbarVisible ? 'ghost' : 'secondary'}
              className={
                mode.toolbarVisible
                  ? 'size-[44px] px-0'
                  : 'min-h-[44px] min-w-[44px] gap-1.5 rounded-full bg-bg px-2.5 text-xs text-muted shadow-none'
              }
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
              className="absolute right-0 z-10 mt-2 max-h-[60dvh] w-[min(22rem,calc(100vw-2rem))] min-w-0 overflow-y-auto overscroll-contain rounded-[var(--radius-lg)] border border-line bg-surface p-2 shadow-raised"
            >
              <fieldset aria-label="Reader actions" className="min-w-0">
                {mode.toolbarVisible ? null : (
                  <div className="mb-1 border-b border-line pb-1">
                    <div className="flex items-center gap-px">
                      <BrandHomeLink iconOnly onClick={openHome} />
                      <PrimaryControls {...actions} />
                    </div>
                    <ReadingProgress progress={actions.progress} />
                  </div>
                )}
                <ReadingZoom zoom={mode.zoom} />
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
                  {fullscreen.failure ? (
                    <FailureBanner
                      title="Fullscreen is unavailable in this window."
                      error={fullscreen.failure.error}
                    />
                  ) : null}
                  <Button
                    variant="ghost"
                    className="min-h-11 justify-start px-2"
                    icon={<Minimize2 size={17} aria-hidden="true" />}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => void closeMode()}
                  >
                    Exit immersive reading mode
                  </Button>
                </div>
              </fieldset>
            </div>
          </div>
        </div>
        {mode.toolbarVisible ? <ReadingProgress progress={actions.progress} /> : null}
      </div>
    </div>
  );
}

function ImmersiveTheme() {
  const [theme, setTheme] = useTheme();
  return (
    <AppearanceSelect label="App theme" options={THEME_LABELS} value={theme} onChange={setTheme} />
  );
}

export function ImmersivePreferences({
  open,
  onOpenChange,
  appearance,
}: Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appearance: ReaderAppearance;
}>) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Reading preferences">
      <div className="grid gap-4">
        <ImmersiveTheme />
        <BookAppearanceSettings
          defaults={appearance.deviceText}
          layout={appearance.bookLayout}
          onChange={appearance.setBookLayout}
          onDefaultsChange={appearance.setDeviceText}
        />
        <AppearanceSelect
          label="Playback highlighting"
          options={READING_TEXT_OPTIONS.highlight}
          value={appearance.deviceText.highlight}
          onChange={(highlight) => appearance.setDeviceText({ highlight })}
        />
        <ParagraphIndentation
          indentation={appearance.indentation}
          label="Indent paragraphs in this book"
        />
      </div>
    </Dialog>
  );
}
