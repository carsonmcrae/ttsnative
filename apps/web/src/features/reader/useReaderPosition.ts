// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Coordinate the displayed section, saved position, and playback commands for one reader.
 * Scope: Follow section changes, apply skipped sentences, and expose the measured highlighted word.
 * Does NOT belong: Rendering the reader or owning the audio element.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDocumentStyles } from '@/api/stylingQueries';
import type { DocumentDetail, DocumentStyles } from '@/api/types';
import type { PlayerDocument, PlayerState } from '@/features/player/controller';
import { usePlayer } from '@/features/player/PlayerProvider';
import { readingWord } from '@/lib/wordTiming';

function toPlayerDocument(doc: DocumentDetail, skipped: ReadonlySet<number>): PlayerDocument {
  return {
    id: doc.id,
    title: doc.title,
    segmentCount: doc.segmentCount,
    estimatedSeconds: doc.estimatedSeconds,
    sections: doc.sections,
    skipped,
  };
}

function sectionOf(doc: Pick<DocumentDetail, 'sections'>, segment: number): number {
  return (
    doc.sections.find((s) => segment >= s.startSegment && segment < s.startSegment + s.segmentCount)
      ?.index ?? 0
  );
}

/** Narration is under way: playing, or fetching the next sentence to play. */
const isNarrating = (status: string) => status === 'playing' || status === 'loading';

function skippedSentences(styles: DocumentStyles | undefined): Set<number> {
  return new Set((styles?.segments ?? []).filter(({ skip }) => skip).map(({ index }) => index));
}

function useHighlightedWord(state: PlayerState, isLoaded: boolean) {
  const spokenWord = isLoaded ? readingWord(state.wordTimes, state.currentTime) : undefined;
  const wordIndex = spokenWord?.index;
  const wordCount = spokenWord?.count;
  return useMemo(
    () =>
      wordIndex === undefined || wordCount === undefined
        ? undefined
        : { index: wordIndex, count: wordCount },
    [wordIndex, wordCount],
  );
}

export function useReaderPosition(doc: DocumentDetail, requestedSentence: number | null) {
  const { controller, state } = usePlayer();
  const isLoaded = state.document?.id === doc.id;
  const activeIndex = isLoaded ? state.segmentIndex : null;
  const speaking = isLoaded ? (controller.sectionAt(state.segmentIndex)?.index ?? null) : null;
  const [viewed, setViewed] = useState(() =>
    sectionOf(doc, requestedSentence ?? doc.progress?.segmentIndex ?? 0),
  );
  const [followed, setFollowed] = useState(speaking);
  const styling = useDocumentStyles(doc.id);
  const styleByIndex = useMemo(
    () => new Map((styling.data?.segments ?? []).map((style) => [style.index, style])),
    [styling.data],
  );
  const skipped = useMemo(() => skippedSentences(styling.data), [styling.data]);
  const playerDoc = useMemo(() => toPlayerDocument(doc, skipped), [doc, skipped]);

  // Follow the narration at a section boundary, including while the next sentence loads.
  if (speaking !== followed) {
    setFollowed(speaking);
    if (speaking !== null && isNarrating(state.status)) setViewed(speaking);
  }

  useEffect(() => {
    if (requestedSentence !== null || state.document?.id !== doc.id)
      void controller.load(playerDoc, requestedSentence ?? doc.progress?.segmentIndex ?? 0, false);
    // Only when the document changes; the player owns the position afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.id, requestedSentence]);

  // A corrected section changes the document; the player keeps following the new boundaries.
  useEffect(() => controller.refresh(playerDoc), [controller, playerDoc]);

  const jumpTo = (segmentIndex: number, sectionIndex: number) => {
    setViewed(sectionIndex);
    if (isLoaded) void controller.seek(segmentIndex);
    else void controller.load(playerDoc, segmentIndex, false);
  };
  const playFrom = useCallback(
    (index: number) => {
      const { document, segmentIndex, status } = controller.getState();
      if (document?.id === playerDoc.id && index === segmentIndex && status !== 'playing')
        void controller.play('gesture');
      else void controller.load(playerDoc, index, true);
    },
    [controller, playerDoc],
  );
  const resumeAt = isLoaded ? state.segmentIndex : (doc.progress?.segmentIndex ?? 0);
  const narrationChanged = useCallback(
    (styles: DocumentStyles | undefined, indexes?: readonly number[]) => {
      const loaded = controller.getState().document;
      if (loaded?.id !== doc.id) return;
      if (styles) controller.refresh({ ...loaded, skipped: skippedSentences(styles) });
      void controller.refreshAudio(indexes);
    },
    [controller, doc.id],
  );
  const stylingChanged = useCallback(() => narrationChanged(undefined), [narrationChanged]);
  const playingThis = isLoaded && isNarrating(state.status);
  const word = useHighlightedWord(state, isLoaded);
  return {
    controller,
    state,
    activeIndex,
    speaking,
    viewed,
    setViewed,
    styling,
    styleByIndex,
    skipped,
    playerDoc,
    jumpTo,
    playFrom,
    resumeAt,
    stylingChanged,
    narrationChanged,
    playingThis,
    isLoaded,
    word,
  };
}
