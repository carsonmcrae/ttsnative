// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Preserve the live reader's listening position when its underlying text changes.
 * Scope: Pause while saving, remap to the new revision, and recover from failed saves or refreshes.
 * Does NOT belong: Revision forms, cache invalidation or user-facing error messages.
 */
import type { QueryClient } from '@tanstack/react-query';
import { isRevisionConflict } from '@/api/documentEditorQueries';
import { keys } from '@/api/queries';
import type { DocumentDetail, DocumentStyles, SectionContent, SectionOut } from '@/api/types';
import type { PlaybackController, PlayerState } from '@/features/player/controller';
import { remapReadingPosition } from './readerPassages';

type RevisionPlayer = Pick<
  PlaybackController,
  'getState' | 'sectionAt' | 'pause' | 'unload' | 'load' | 'play'
>;
interface LivePosition {
  position: number;
  section: SectionOut | undefined;
  text: SectionContent | undefined;
  wasPlaying: boolean;
  wasSaved: boolean;
}

function isPlaying(state: PlayerState) {
  return state.status === 'playing' || state.status === 'loading';
}

function positionAfterRevision(client: QueryClient, updated: DocumentDetail, before: LivePosition) {
  const section = updated.sections[before.section?.index ?? 0];
  const sectionKey = section && keys.section(updated.id, section.index);
  const next =
    sectionKey && !client.getQueryState(sectionKey)?.isInvalidated
      ? client.getQueryData<SectionContent>(sectionKey)
      : undefined;
  const saved = before.wasSaved ? updated.progress?.segmentIndex : undefined;
  return remapReadingPosition(before.position, before.section, section, before.text, next, saved);
}

function reloadAfterRevision(
  id: string,
  controller: RevisionPlayer,
  client: QueryClient,
  before: LivePosition,
  replayFrom?: number,
) {
  const current = controller.getState();
  if (current.document?.id !== id) return;
  const updated = client.getQueryData<DocumentDetail>(keys.document(id));
  if (!updated || client.getQueryState(keys.document(id))?.isInvalidated) {
    // The old audio and positions cannot be used if fetching a saved revision failed.
    controller.unload();
    return;
  }

  const samePosition = current.segmentIndex === before.position;
  const position = samePosition
    ? (replayFrom ?? positionAfterRevision(client, updated, before))
    : current.segmentIndex;
  const styles = client.getQueryData<DocumentStyles>([...keys.document(id), 'styles']);
  const skipped = new Set(styles?.segments.filter(({ skip }) => skip).map(({ index }) => index));
  const resume =
    isPlaying(current) || (samePosition && (before.wasPlaying || replayFrom !== undefined));
  void controller.load(
    {
      ...current.document,
      sections: updated.sections,
      segmentCount: updated.segmentCount,
      estimatedSeconds: updated.estimatedSeconds,
      skipped,
    },
    position,
    resume,
    true,
  );
}

export async function saveReaderRevision(
  doc: DocumentDetail,
  controller: RevisionPlayer,
  client: QueryClient,
  write: () => Promise<unknown>,
  done?: () => void,
  replayFrom?: number,
) {
  const player = controller.getState();
  const position = player.segmentIndex;
  const ownDocument = player.document?.id === doc.id;
  const section = ownDocument ? controller.sectionAt(position) : undefined;
  const before = {
    position,
    section,
    text: section && client.getQueryData<SectionContent>(keys.section(doc.id, section.index)),
    wasPlaying: ownDocument && isPlaying(player),
    wasSaved: doc.progress?.segmentIndex === position,
  };
  if (before.wasPlaying) controller.pause(false);

  try {
    await write();
  } catch (error) {
    const current = controller.getState();
    if (isRevisionConflict(error)) {
      reloadAfterRevision(doc.id, controller, client, before);
    } else if (
      before.wasPlaying &&
      current.document?.id === doc.id &&
      current.segmentIndex === position &&
      current.status === 'paused'
    ) {
      void controller.play();
    }
    return;
  }

  reloadAfterRevision(doc.id, controller, client, before, replayFrom);

  done?.();
}
