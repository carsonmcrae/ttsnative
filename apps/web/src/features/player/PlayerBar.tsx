// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: The persistent audio player docked at the bottom of every screen.
 * Scope: Resize and close the dock, and wire playback to transport, voice, speed, bookmarks, mixer,
 *   sleep-timer and export controls; persists voice/speed choices as preferences; enables keyboard shortcuts;
 *   moves controls to a compact layout when the dock is narrow and
 *   announces errors to assistive technology.
 * Does NOT belong: Playback logic (controller.ts) or presentational pieces (PlayerParts.tsx).
 */
import { SpeechWait } from '@/features/engines/Startup';
import { Bookmark, BookmarkCheck, Download, Keyboard } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { usePreferences, useSavePreferences, useVoices } from '@/api/queries';
import { IconButton } from '@/components/ui/Button';
import { useBookmarkToggle } from '@/features/bookmarks/useBookmarkToggle';
import { MixerMenu } from '@/features/mixer/MixerMenu';
import { ExportDialog } from '@/features/reader/ExportDialog';
import type { PlayerState } from './controller';
import { ClosePlayer } from './ClosePlayer';
import { DockResizeHandle, useDockSize } from './DockResize';
import {
  ErrorStrip,
  nextSpeed,
  ClipPosition,
  PositionSlider,
  ShortcutSheet,
  SpeedMenu,
  Transport,
} from './PlayerParts';
import { usePlayer } from './PlayerProvider';
import { SentenceTakes } from './SentenceTakes';
import { SleepMenu } from './SleepMenu';
import { useShortcuts } from './useShortcuts';
import { VoicePicker } from './VoicePicker';
import './playerDock.css';

function usePlayerPreferences() {
  const { controller } = usePlayer();
  const preferences = usePreferences();
  const save = useSavePreferences();
  const persist = useCallback(
    (patch: { defaultVoiceId?: string; playbackRate?: number }) => {
      if (preferences.data) save.mutate({ ...preferences.data, ...patch });
    },
    [preferences.data, save],
  );
  const changeRate = useCallback(
    (rate: number) => {
      controller.setRate(rate);
      persist({ playbackRate: rate });
    },
    [controller, persist],
  );
  const changeVoice = useCallback(
    (voiceId: string) => {
      void controller.setVoice(voiceId);
      persist({ defaultVoiceId: voiceId });
    },
    [controller, persist],
  );
  return { changeRate, changeVoice };
}

/** Fraction of the document already heard, including progress inside the current sentence. */
function listenedFraction(state: PlayerState, position: number, count: number): number {
  const within = state.duration > 0 ? state.currentTime / state.duration : 0;
  return Math.min((position + within) / count, 1);
}

export function PlayerBar() {
  const { controller, state } = usePlayer();
  const dock = useDockSize();
  const voices = useVoices();
  const { changeRate, changeVoice } = usePlayerPreferences();
  const [scrub, setScrub] = useState<number | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const openHelp = useCallback(() => setHelpOpen(true), []);
  const { document, status, rate } = state;
  const bookmark = useBookmarkToggle(document?.id ?? null, state.segmentIndex);
  useShortcuts(controller, {
    enabled: Boolean(document),
    onRateChange: changeRate,
    onHelp: openHelp,
    onBookmark: bookmark.toggle,
  });
  if (!document) return null;

  const count = Math.max(document.segmentCount, 1);
  const position = scrub ?? state.segmentIndex;
  const section = controller.sectionAt(position);
  const busy = status === 'loading';
  const bookmarkButton = (size: 'sm' | 'md') => (
    <IconButton
      label={bookmark.bookmarked ? 'Remove the bookmark' : 'Bookmark this sentence'}
      icon={bookmark.bookmarked ? <BookmarkCheck size={17} /> : <Bookmark size={17} />}
      size={size}
      active={bookmark.bookmarked}
      disabled={bookmark.busy}
      data-interface-outcome=""
      onClick={bookmark.toggle}
    />
  );
  const sleepMenu = (
    <SleepMenu sleep={state.sleep} onChange={(choice) => controller.setSleepTimer(choice)} />
  );
  const shortcutsButton = (
    <IconButton label="Keyboard shortcuts" icon={<Keyboard size={18} />} onClick={openHelp} />
  );
  const voicePicker = (compact: boolean) => (
    <VoicePicker
      compact={compact}
      voices={voices.data ?? []}
      value={state.voiceId}
      onChange={changeVoice}
    />
  );

  return (
    <section
      aria-label="Audio player"
      className="player-dock relative shrink-0 border-t border-line bg-player pt-(--dock-chrome) [--dock-chrome:1.5rem]"
    >
      <div className="dock-actions absolute inset-x-0 top-0 z-10 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start">
        <DockResizeHandle {...dock} />
        <ClosePlayer key={document.id} documentId={document.id} />
      </div>
      <div className="max-h-[calc(min(50dvh,20rem)-var(--dock-chrome)-1px)] [scrollbar-gutter:stable_both-edges] overflow-y-auto">
        <div style={{ zoom: dock.size / 100 }}>
          {busy ? (
            <SpeechWait engineId={voices.data?.find((v) => v.id === state.voiceId)?.engineId} />
          ) : null}
          {status === 'error' ? (
            <ErrorStrip error={state.error} onRetry={() => void controller.play('gesture')} />
          ) : null}
          <div className="@container mx-auto max-w-6xl px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-5">
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 @min-[56rem]:gap-4">
              <Link
                to={`/read/${document.id}`}
                className="min-w-0 rounded-[var(--radius-sm)] @min-[56rem]:max-w-64"
                aria-label={`Open ${document.title}`}
              >
                <p className="truncate text-sm font-medium">{document.title}</p>
                <p className="truncate text-xs text-muted">{section?.title ?? <>&nbsp;</>}</p>
              </Link>
              <Transport
                controller={controller}
                busy={busy}
                playing={status === 'playing' || busy}
              />
              {/* Move the mixer into the position row when the dock has room for the full toolbar. */}
              <div className="flex justify-self-end @min-[56rem]:hidden">
                <MixerMenu />
              </div>
              <div className="hidden min-w-0 flex-wrap items-center justify-end gap-0.5 @min-[56rem]:flex">
                {voicePicker(false)}
                <SpeedMenu rate={rate} onChange={changeRate} />
                {bookmarkButton('md')}
                {sleepMenu}
                <IconButton
                  label="Export audio"
                  icon={<Download size={18} />}
                  onClick={() => setExportOpen(true)}
                />
                {shortcutsButton}
              </div>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted tabular-nums">
              {voices.data?.find((v) => v.id === state.voiceId)?.engineId === 'chatterbox' ? (
                <SentenceTakes
                  key={[document.id, state.segmentIndex, state.voiceId].join(':')}
                  documentId={document.id}
                  index={state.segmentIndex}
                  voiceId={state.voiceId}
                />
              ) : null}
              {count === 1 && state.duration > 0 ? (
                <ClipPosition
                  currentTime={state.currentTime}
                  duration={state.duration}
                  onSeek={(time) => controller.seekTime(time)}
                />
              ) : (
                <PositionSlider
                  position={position}
                  count={count}
                  fraction={listenedFraction(state, position, count)}
                  totalSeconds={document.estimatedSeconds / rate}
                  onScrub={setScrub}
                  onCommit={(value) => {
                    void controller.seek(value);
                    // The slider reports a keyboard commit before its matching preview update.
                    queueMicrotask(() => setScrub(null));
                  }}
                />
              )}
              <div className="ml-auto flex items-center @min-[56rem]:hidden">
                {voicePicker(true)}
                {bookmarkButton('sm')}
                {sleepMenu}
                <button
                  type="button"
                  aria-label={`Playback speed ${rate}×. Change speed`}
                  onClick={() => changeRate(nextSpeed(rate))}
                  className="h-9 rounded-[var(--radius-md)] px-2 font-medium tabular-nums"
                >
                  {rate}×
                </button>
                <IconButton
                  label="Export audio"
                  icon={<Download size={17} />}
                  size="sm"
                  onClick={() => setExportOpen(true)}
                />
                <div className="hidden md:flex">{shortcutsButton}</div>
              </div>
              <div className="-ml-1 hidden @min-[56rem]:flex">
                <MixerMenu />
              </div>
            </div>
          </div>
        </div>
      </div>
      <ShortcutSheet open={helpOpen} onOpenChange={setHelpOpen} />
      <ExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        documentId={document.id}
        sections={document.sections}
        currentSection={section?.index ?? 0}
        voiceId={state.voiceId}
        pace={state.pace}
      />
    </section>
  );
}
