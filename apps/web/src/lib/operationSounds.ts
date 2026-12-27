// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Play feedback for confirmed user operations rather than the controls that started them.
 * Scope: Semantic outcomes, mutation callbacks, and one result for a whole batch.
 * Does NOT belong: Background polling, form validation, or individual audio signals.
 */
import { playInterfaceSound } from './interfaceSounds';
import type { InterfaceCue } from './interfaceCueAudio';

type Outcome = 'started' | 'canceled' | 'completed' | 'deleted' | 'failed' | 'partial';
type Success = 'started' | 'completed' | 'deleted';

const CUES: Record<Outcome, InterfaceCue> = {
  started: 'play',
  canceled: 'pause',
  completed: 'success',
  deleted: 'trash',
  failed: 'failure',
  partial: 'failure',
};

export function announceOperation(outcome: Outcome): void {
  if (outcome === 'started' || outcome === 'canceled')
    playInterfaceSound(CUES[outcome], false, { outcome: true });
  else playInterfaceSound(CUES[outcome]);
}

export function operationCallback<Result>(outcome: Outcome, action?: () => Result) {
  return () => {
    announceOperation(outcome);
    return action?.();
  };
}

export function announceBatch(completed: number, requested: number, success: Success): void {
  if (requested > 0) {
    const incomplete = completed === 0 ? 'failed' : 'partial';
    announceOperation(completed === requested ? success : incomplete);
  }
}

/** Stop on the first refusal; retries work only on the unfinished items. */
export async function runOperationBatch<Item>(
  items: readonly Item[],
  run: (item: Item) => Promise<void>,
  success: Success,
): Promise<readonly Item[]> {
  let completed = 0;
  try {
    for (const item of items) {
      await run(item);
      completed += 1;
    }
  } catch {
    // The mutation owns the error shown to the user; preserve only the unfinished items here.
  }
  announceBatch(completed, items.length, success);
  return items.slice(completed);
}
