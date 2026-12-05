// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify Markdown-safe indentation and textarea selection mapping.
 * Scope: Cursor and multiline changes, list and quote markers, and the editing fallback.
 * Does NOT belong: Visual editor transactions or persistence.
 */
import { expect, it, vi } from 'vitest';
import { indentMarkdownTextarea, PROSE_INDENT as tab } from './markdownIndent';

function edit(text: string, from: number, to = from, direction: SelectionDirection = 'none') {
  const field = document.createElement('textarea');
  field.value = text;
  field.setSelectionRange(from, to, direction);
  const changed = vi.fn();
  return {
    field,
    changed,
    indent: (outdent = false, limit?: number) =>
      indentMarkdownTextarea(field, outdent, changed, limit),
  };
}

type SelectionDirection = 'forward' | 'backward' | 'none';

it('indents only prose in selected Markdown lines and preserves a backward selection', () => {
  const text = '> - alpha\n\n---\n## bravo';
  const { field, indent, changed } = edit(text, 0, text.length, 'backward');
  indent();
  const indented = `> - ${tab}alpha\n\n---\n## ${tab}bravo`;
  expect(field.value).toBe(indented);
  expect(changed).toHaveBeenCalledWith(indented);
  expect([field.selectionStart, field.selectionEnd, field.selectionDirection]).toEqual([
    0,
    indented.length,
    'backward',
  ]);
  indent(true);
  expect(field.value).toBe(text);
});

it('inserts after a heading marker, then outdents immediately before the caret', () => {
  const { field, indent } = edit('## Chapter\nMore', 1);
  indent();
  expect(field.value).toBe(`## ${tab}Chapter\nMore`);
  field.setSelectionRange(4, 4);
  indent(true);
  expect(field.value).toBe('## Chapter\nMore');
  expect(field.selectionStart).toBe(3);
});

it('leaves delimiters, existing plain lines, and over-limit edits unchanged', () => {
  const fence = edit('```ts', 1);
  fence.indent();
  expect(fence.changed).not.toHaveBeenCalled();
  const plain = edit('body', 2);
  plain.indent(true);
  plain.indent(false, 4);
  expect(plain.field.value).toBe('body');
  expect(plain.changed).not.toHaveBeenCalled();
});

it('keeps native editing history when the browser can perform the operation', () => {
  const { field, indent, changed } = edit('body', 2);
  const original = Object.getOwnPropertyDescriptor(document, 'execCommand');
  const command = vi.fn((_name: string, _show: boolean, text: string) => {
    field.setRangeText(text, field.selectionStart, field.selectionEnd);
    return true;
  });
  Object.defineProperty(document, 'execCommand', { value: command, configurable: true });
  try {
    indent();
    expect(command).toHaveBeenCalledWith('insertText', false, tab);
    expect(field.value).toBe(`bo${tab}dy`);
    expect(changed).not.toHaveBeenCalled();
  } finally {
    if (original) Object.defineProperty(document, 'execCommand', original);
    else Reflect.deleteProperty(document, 'execCommand');
  }
});
