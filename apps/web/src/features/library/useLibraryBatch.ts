// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep unfinished library actions available for retry.
 * Scope: Sequential work, pending items, busy state, and closing after success.
 * Does NOT belong: What each action changes or warns about.
 */
import { useState } from 'react';
import { runOperationBatch } from '@/lib/operationSounds';

export function useLibraryBatch<Item>(items: readonly Item[], onClose: () => void) {
  const [remaining, setRemaining] = useState(items);
  const [busy, setBusy] = useState(false);
  async function run(action: (item: Item) => Promise<void>, cue: 'deleted' | 'completed') {
    setBusy(true);
    const unfinished = await runOperationBatch(remaining, action, cue);
    if (unfinished.length === 0) onClose();
    else {
      setRemaining(unfinished);
      setBusy(false);
    }
  }
  return {
    remaining,
    busy,
    run,
    close: () => {
      if (!busy) onClose();
    },
  };
}
