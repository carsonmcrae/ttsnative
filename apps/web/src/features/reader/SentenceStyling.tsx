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
      setSelected({
        ranges,
        indexes,
        first,
        last: more.at(-1) ?? first,
        text: document.getSelection()?.toString() ?? '',
      });
    };
    document.addEventListener('selectionchange', update);
    return () => document.removeEventListener('selectionchange', update);
  }, [root]);
  return selected;
}

const TOOL_GAP = 8;

function positionTools(toolbar: HTMLFieldSetElement, reader: HTMLElement, text: HTMLElement) {
  const selection = document.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : undefined;
  if (!range || typeof range.getBoundingClientRect !== 'function') return;

  const viewport = window.visualViewport ?? {
    offsetTop: 0,
    offsetLeft: 0,
    width: window.innerWidth,
    height: window.innerHeight,
  };
  const scrollport = reader.getBoundingClientRect();
  const column = text.getBoundingClientRect();
  const selected = range.getBoundingClientRect();
  // The main scrollport excludes app navigation and the player. The text column excludes Contents.
  const top = Math.max(scrollport.top, viewport.offsetTop) + TOOL_GAP;
  const bottom = Math.min(scrollport.bottom, viewport.offsetTop + viewport.height) - TOOL_GAP;
  const left = Math.max(scrollport.left, column.left, viewport.offsetLeft) + TOOL_GAP;
  const right =
    Math.min(scrollport.right, column.right, viewport.offsetLeft + viewport.width) - TOOL_GAP;

  // Apply the bounds before measuring so wrapped rows and the scrollable fallback fit the Reader.
  toolbar.style.maxWidth = `${Math.max(0, right - left)}px`;
  toolbar.style.maxHeight = `${Math.max(0, bottom - top)}px`;
  const { width, height } = toolbar.getBoundingClientRect();
  const spaceAbove = selected.top - TOOL_GAP - top;
  const spaceBelow = bottom - selected.bottom - TOOL_GAP;
  const above = spaceAbove >= height || (spaceBelow < height && spaceAbove >= spaceBelow);
  const preferredTop = above ? selected.top - height - TOOL_GAP : selected.bottom + TOOL_GAP;
  toolbar.style.top = `${Math.max(top, Math.min(bottom - height, preferredTop))}px`;
  const center = selected.left + selected.width / 2;
  toolbar.style.left = `${Math.max(left + width / 2, Math.min(right - width / 2, center))}px`;
}

/** Keep the controls beside the selection inside the visible Reader column. */
function SelectionTools({
  selection,
  root,
  children,
}: Readonly<{
  selection: Selected;
  root: RefObject<HTMLElement | null>;
  children: ReactNode;
}>) {
  const tools = useRef<HTMLFieldSetElement>(null);
  useLayoutEffect(() => {
    const toolbar = tools.current;
    const reader = toolbar?.closest('main');
    const text = root.current;
    if (!toolbar || !reader || !text) return undefined;
    const position = () => positionTools(toolbar, reader, text);
    let frame: number | undefined;
    const schedule = () => {
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        position();
      });
    };
    position();
    const resize = new ResizeObserver(schedule);
    for (const element of [reader, toolbar.parentElement!, text, toolbar]) {
      resize.observe(element);
    }
    const viewport = window.visualViewport;
    reader.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    viewport?.addEventListener('resize', schedule);
    viewport?.addEventListener('scroll', schedule);
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      resize.disconnect();
      reader.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      viewport?.removeEventListener('resize', schedule);
      viewport?.removeEventListener('scroll', schedule);
    };
  }, [root, selection]);
  return (
    <fieldset
      ref={tools}

      aria-label="Text selection tools"
      className="fixed z-40 flex w-max min-w-0 -translate-x-1/2 flex-wrap content-start justify-center gap-2 overflow-y-auto overscroll-contain"
    >
      {children}
    </fieldset>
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
        <SelectionTools selection={selected} root={root}>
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
