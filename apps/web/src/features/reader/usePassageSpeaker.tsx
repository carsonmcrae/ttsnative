// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep passage correction anchored to the reader sentence that opened it.
 * Scope: Opens the correction dialog from selected text or the current playback position and
 *   returns keyboard focus to the sentence if it is visible after dismissal.
 * Does NOT belong: Quote attribution, correcting voices, or document-wide cast review.
 */
import { type RefObject, useState } from 'react';
import { usePlayer } from '@/features/player/PlayerProvider';
import { PassageSpeakerDialog } from './CastReview';

export function usePassageSpeaker(
  documentId: string,
  textRoot: RefObject<HTMLElement | null>,
  onChanged: () => void,
) {
  const [index, setIndex] = useState<number | null>(null);
  const { state, controller } = usePlayer();
  const returnFocus = (event: Event) => {
    const sentence = textRoot.current?.querySelector<HTMLElement>(
      `.reader-seg[data-index="${index}"]`,
    );
    if (!sentence) return;
    event.preventDefault();
    sentence.focus({ preventScroll: true });
  };
  const dialog =
    index === null ? null : (
      <PassageSpeakerDialog
        documentId={documentId}
        index={index}
        voiceId={state.voiceId}
        pace={state.pace}
        onChanged={onChanged}
        onPreview={() => controller.pause()}
        onClose={() => setIndex(null)}
        onCloseAutoFocus={returnFocus}
      />
    );
  return { open: setIndex, dialog };
}
