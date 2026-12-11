// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Undo and redo visual paragraph indentation in the reading-text editor.
 * Scope: Formatting history anchored to the textarea's current text so typing keeps native Undo.
 * Does NOT belong: Persistent edit history or text storage.
 */
import type { EditRequest } from '@/api/types';

type Indent = Exclude<EditRequest['indentation'], undefined>;
type Change = Readonly<{ before: Indent; after: Indent; text: string }>;

function redoRequested(event: KeyboardEvent): boolean | undefined {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    !(event.ctrlKey || event.metaKey)
  )
    return undefined;
  const key = event.key.toLowerCase();
  if (key !== 'z' && key !== 'y') return undefined;
  return key === 'y' || event.shiftKey;
}

export function paragraphIndentHistory() {
  const applied: Change[] = [];
  const undone: Change[] = [];
  return {
    record(change: Change) {
      applied.push(change);
      undone.length = 0;
    },
    reset() {
      applied.length = 0;
      undone.length = 0;
    },
    dropRedo() {
      undone.length = 0;
    },
    replay(event: KeyboardEvent, text: string, indentation: Indent): Indent | undefined {
      const redo = redoRequested(event);
      if (redo === undefined) return undefined;
      const source = redo ? undone : applied;
      const change = source.at(-1);
      if (change?.text !== text || (redo ? change.before : change.after) !== indentation)
        return undefined;
      event.preventDefault();
      source.pop();
      (redo ? applied : undone).push(change);
      return redo ? change.after : change.before;
    },
  };
}
