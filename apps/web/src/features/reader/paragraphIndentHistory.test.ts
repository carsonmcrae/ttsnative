// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify paragraph-format undo stays separate from browser text undo.
 * Scope: Keyboard shortcuts, text anchors, and redo invalidation.
 * Does NOT belong: Saving paragraph formatting.
 */
import { expect, it } from 'vitest';
import { paragraphIndentHistory } from './paragraphIndentHistory';

const change = { before: null, after: 'indent', text: 'A draft.' } as const;
const shortcut = (options: KeyboardEventInit = {}) =>
  new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, cancelable: true, ...options });

it('undoes and redoes matching paragraph formatting without changing the text', () => {
  const history = paragraphIndentHistory();
  history.record(change);
  const undo = shortcut();
  expect(history.replay(undo, change.text, change.after)).toBe(change.before);
  expect(undo.defaultPrevented).toBe(true);
  const redo = shortcut({ ctrlKey: false, metaKey: true, shiftKey: true });
  expect(history.replay(redo, change.text, change.before)).toBe(change.after);
  expect(redo.defaultPrevented).toBe(true);
  expect(history.replay(shortcut(), change.text, change.after)).toBe(change.before);
  expect(history.replay(shortcut({ key: 'Y' }), change.text, change.before)).toBe(change.after);
});

it('leaves browser shortcuts alone when text, format, or keyboard state no longer match', () => {
  const history = paragraphIndentHistory();
  history.record(change);
  const handled = shortcut();
  handled.preventDefault();
  for (const event of [
    handled,
    shortcut({ isComposing: true }),
    shortcut({ altKey: true }),
    shortcut({ ctrlKey: false }),
    shortcut({ key: 'x' }),
  ]) {
    expect(history.replay(event, change.text, change.after)).toBeUndefined();
  }
  const undo = shortcut();
  expect(history.replay(undo, 'Different text', change.after)).toBeUndefined();
  expect(history.replay(undo, change.text, change.before)).toBeUndefined();
  expect(undo.defaultPrevented).toBe(false);
  expect(history.replay(undo, change.text, change.after)).toBe(change.before);
});

it('drops redo after a divergent edit and clears all history when the target changes', () => {
  const history = paragraphIndentHistory();
  history.record(change);
  history.replay(shortcut(), change.text, change.after);
  history.dropRedo();
  expect(history.replay(shortcut({ key: 'y' }), change.text, change.before)).toBeUndefined();
  history.record(change);
  history.reset();
  expect(history.replay(shortcut(), change.text, change.after)).toBeUndefined();
});
