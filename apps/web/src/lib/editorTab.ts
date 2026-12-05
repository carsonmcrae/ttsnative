// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Give long-form editors indentation keys and a way back to ordinary focus navigation.
 * Scope: Tab and Shift+Tab, plus an Escape shortcut that releases the next Tab.
 * Does NOT belong: Defining what an indent means for a particular document format.
 */

export const EDITOR_TAB_EXIT_HINT = 'Press Escape, then Tab to move focus.';
export const EDITOR_TAB_HINT = `Tab indents. Shift+Tab outdents. ${EDITOR_TAB_EXIT_HINT}`;

export function editorTabMode() {
  let exit = false;
  const release = () => {
    exit = true;
  };
  const reset = () => {
    exit = false;
  };
  return {
    release,
    reset,
    handle(event: KeyboardEvent): 'indent' | 'outdent' | undefined {
      if (event.isComposing) return undefined;
      if (event.key === 'Escape') {
        event.preventDefault();
        release();
        return undefined;
      }
      if (event.defaultPrevented || event.key === 'Shift') return undefined;
      const released = exit;
      reset();
      if (event.key !== 'Tab' || released || event.ctrlKey || event.altKey || event.metaKey)
        return undefined;
      event.preventDefault();
      return event.shiftKey ? 'outdent' : 'indent';
    },
  };
}
