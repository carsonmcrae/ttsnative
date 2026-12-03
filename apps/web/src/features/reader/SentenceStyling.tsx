// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Act on what a reader selects in the text: style those sentences, add a sound effect to
 *   them, correct who speaks a quote, or fix how a word is said.
 * Scope: Watches the text selection in the reading view and, while sentences are selected, shows
 *   floating buttons beside it: "Voice & effect" opens the styling dialog for exactly those sentences
 *   (a selection that only touches a sentence's edge doesn't count), "Sound effect" opens the sound
 *   library and places the chosen sound at the first of them (a looping sound plays across all of
 *   them), and for a word or short phrase "Fix pronunciation" opens the pronunciation dialog for it.
 * Does NOT belong: The dialogs themselves (StyleSentencesDialog, SoundLibraryDialog,
 *   FixPronunciationDialog), the Sounds panel's own placement, or the cast dialog.
 */
import { AudioLines, Drama, Sparkles, Volume2 } from 'lucide-react';
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { IgnoreSelection, SentenceStyle, SfxSound } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { FixPronunciationDialog } from '@/features/pronunciation/FixPronunciationDialog';
import { selectedWord } from '@/features/pronunciation/pronunciationRules';
import { useAddSoundEffect } from '@/features/sfx/queries';
import { SoundLibraryDialog } from '@/features/sfx/SoundLibraryDialog';
import { selectedSentenceRanges } from './readerSelection';
import { StyleSentencesDialog } from './StyleSentencesDialog';

/** The sentences a selection inside ``root`` touches, in reading order. */
export function selectedSentences(root: HTMLElement): number[] {
  return selectedSentenceRanges(root).map(({ index }) => index);
}

interface Selected {
  ranges: IgnoreSelection[];
  indexes: number[];
  first: number;
  last: number;
  text: string;
  top: number;
  left: number;
}

function useSelectedSentences(root: RefObject<HTMLElement | null>): Selected | null {
  const [selected, setSelected] = useState<Selected | null>(null);
  useEffect(() => {
    const update = () => {
      const container = root.current;
      const ranges = container ? selectedSentenceRanges(container) : [];
      const indexes = ranges.map(({ index }) => index);
      const [first, ...more] = indexes;
      if (first === undefined) {
        setSelected(null);
        return;
      }
      const range = document.getSelection()?.getRangeAt(0);
      const rect =
        typeof range?.getBoundingClientRect === 'function' ? range.getBoundingClientRect() : null;
      const left = rect ? rect.left + rect.width / 2 : 0;
      setSelected({
        ranges,
        indexes,
        first,
        last: more.at(-1) ?? first,
        text: document.getSelection()?.toString() ?? '',
        top: Math.max((rect?.top ?? 0) - 48, 8),
        left: Math.min(Math.max(left, 160), window.innerWidth - 160),
      });
    };
    document.addEventListener('selectionchange', update);
    return () => document.removeEventListener('selectionchange', update);
  }, [root]);
  return selected;
}

/** Fit above the whole selection when possible, accounting for wrapped controls on phones. */
function SelectionTools({
  selection,
  children,
}: Readonly<{ selection: Selected; children: ReactNode }>) {
  const tools = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const toolbar = tools.current;
    if (!toolbar) return undefined;
    const position = () => {
      const current = document.getSelection();
      const range = current?.rangeCount ? current.getRangeAt(0) : undefined;
      if (!range || typeof range.getBoundingClientRect !== 'function') return;
      const { top, bottom, left, width } = range.getBoundingClientRect();
      const size = toolbar.getBoundingClientRect();
      if (size.height === 0) return;
      const gap = 8;
      const availableBelow = window.innerHeight - bottom;
      const above = top - size.height - gap;
      const below = bottom + gap;
      const preferredTop = above >= gap || top > availableBelow ? above : below;
      const maxTop = window.innerHeight - size.height - gap;
      toolbar.style.top = `${Math.max(gap, Math.min(maxTop, preferredTop))}px`;
      const side = size.width / 2 + gap;
      toolbar.style.left = `${Math.max(side, Math.min(window.innerWidth - side, left + width / 2))}px`;
    };
    position();
    const resize = new ResizeObserver(position);
    resize.observe(toolbar);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      resize.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [selection]);
  return (
    <div
      ref={tools}
      role="group"
      aria-label="Text selection tools"
      className="fixed z-40 flex max-h-[calc(100dvh-1rem)] w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-wrap justify-center gap-2 overflow-y-auto"
      style={{ top: selection.top, left: selection.left }}
    >
      {children}
    </div>
  );
}

/** How many sentences after its own an effect may last (the server's `sfx.store.MAX_SPAN`). */
const MAX_SPAN = 60;

/** The sound library for the selected sentences: a pick is placed at the first of them. */
function SelectionSound({
  documentId,
  first,
  last,
  onClose,
}: Readonly<{ documentId: string; first: number; last: number; onClose: () => void }>) {
  const add = useAddSoundEffect(documentId);
  const pick = (sound: SfxSound) =>
    add.mutate(
      {
        segmentIndex: first,
        soundId: sound.id,
        position: 0,
        offsetMs: 0,
        // A looping sound plays across the selection, up to the longest span the server keeps; a
        // one-off plays once.
        untilSegment: sound.loop ? Math.min(last, first + MAX_SPAN) : null,
      },
      { onSuccess: onClose },
    );
  const where = last > first ? 'the first selected sentence' : 'this sentence';
  return (
    <SoundLibraryDialog
      open
      onOpenChange={onClose}
      title="Add a sound effect"
      description={`It will play at the start of ${where}; you can move or remove it in the Sounds panel. Turn sound effects on in the audio mixer to hear it.`}
      busy={add.isPending}
      onPick={pick}
      error={add.isError ? add.error : undefined}
    />
  );
}

/** Buttons floating beside the selected sentences: style them, add a sound, or fix a word. */
export function SelectionStyler({
  documentId,
  root,
  styles,
  voiceId,
  onChanged,
  onCorrectSpeaker,
  renderSelectionActions,
  renderNarrationActions,
}: Readonly<{
  documentId: string;
  root: RefObject<HTMLElement | null>;
  styles: ReadonlyMap<number, SentenceStyle>;
  voiceId: string;
  onChanged: () => void;
  onCorrectSpeaker: (index: number) => void;
  renderSelectionActions?: (indexes: readonly number[]) => ReactNode;
  renderNarrationActions?: ((ranges: readonly IgnoreSelection[]) => ReactNode) | undefined;
}>) {
  const selected = useSelectedSentences(root);
  const [editing, setEditing] = useState<number[] | null>(null);
  const [sounding, setSounding] = useState<{ first: number; last: number } | null>(null);
  const [fixing, setFixing] = useState<string | null>(null);
  const word = selected ? selectedWord(selected.text) : null;
  const extra = selected ? renderSelectionActions?.(selected.indexes) : null;
  const narration = selected ? renderNarrationActions?.(selected.ranges) : null;
  const fix = (picked: string, index: number | undefined) => {
    // The dialog hands focus back to what had it: the sentence the word is in.
    const sentence = root.current?.querySelector<HTMLElement>(`.reader-seg[data-index="${index}"]`);
    sentence?.focus({ preventScroll: true });
    setFixing(picked);
  };
  return (
    <>
      {selected && !editing && !sounding && fixing === null ? (
        <SelectionTools selection={selected}>
          {narration}
          <Button
            size="sm"
            variant="primary"
            icon={<Sparkles size={14} />}
            // Keep the selection: a mousedown would otherwise clear it before the click.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setEditing(selected.indexes)}
          >
            Voice & effect
            {selected.indexes.length > 1 ? ` (${selected.indexes.length})` : ''}
          </Button>
          {selected.first === selected.last ? (
            <Button
              size="sm"
              icon={<Drama size={14} />}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onCorrectSpeaker(selected.first)}
            >
              Correct speaker
            </Button>
          ) : null}
          <Button
            size="sm"
            icon={<Volume2 size={14} />}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setSounding({ first: selected.first, last: selected.last })}
          >
            Sound effect
          </Button>
          {word ? (
            <Button
              size="sm"
              icon={<AudioLines size={14} />}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => fix(word, selected.indexes[0])}
            >
              Fix pronunciation
            </Button>
          ) : null}
          {extra}
        </SelectionTools>
      ) : null}
      {fixing === null ? null : (
        <FixPronunciationDialog
          documentId={documentId}
          word={fixing}
          voiceId={voiceId}
          onClose={() => setFixing(null)}
          onSaved={onChanged}
        />
      )}
      {sounding ? (
        <SelectionSound documentId={documentId} {...sounding} onClose={() => setSounding(null)} />
      ) : null}
      {editing ? (
        <StyleSentencesDialog
          documentId={documentId}
          indexes={editing}
          styles={styles}
          voiceId={voiceId}
          onClose={() => setEditing(null)}
          onChanged={onChanged}
        />
      ) : null}
    </>
  );
}
