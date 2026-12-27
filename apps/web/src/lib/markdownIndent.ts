// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Insert Markdown-safe prose indentation into source textareas.
 * Scope: A literal em space, selected lines, caret mapping, and native editing history.
 * Does NOT belong: Rendering an indent or persisting paragraph metadata.
 */

export const PROSE_INDENT = '\u2003';

interface TextChange {
  start: number;
  end: number;
  replacement: string;
}

function lineStart(text: string, offset: number) {
  return text.slice(0, offset).lastIndexOf('\n') + 1;
}

const QUOTE_PREFIX = /^[ \t]*(?:>[ \t]*)*/;
const BLOCK_PREFIX = /^(?:#{1,6}|[-+*]|\d{1,9}[.)])[ \t]+/;
const FENCE = /^(?:\x60{3,}|~{3,})/;
const RULE = /^(?:[-*_][ \t]*){3,}$/;

function writableStart(text: string, start: number, lineEnd: number) {
  const line = text.slice(start, lineEnd);
  const content = line.replace(/^[ \t]+/, '');
  if (FENCE.test(content) || /^=+[ \t]*$/.test(content) || RULE.test(content)) return undefined;
  return lineEnd - line.replace(QUOTE_PREFIX, '').replace(BLOCK_PREFIX, '').length;
}

function changeLine(
  text: string,
  offset: number,
  lineEnd: number,
  outdent: boolean,
): TextChange | undefined {
  const start = writableStart(text, offset, lineEnd);
  if (start === undefined) return undefined;
  if (outdent)
    return text[start] === PROSE_INDENT ? { start, end: start + 1, replacement: '' } : undefined;
  return text.slice(start, lineEnd).trim()
    ? { start, end: start, replacement: PROSE_INDENT }
    : undefined;
}

function singleIndent(text: string, start: number, firstLine: number, outdent: boolean) {
  const nextBreak = text.indexOf('\n', start);
  const prose = writableStart(text, firstLine, nextBreak === -1 ? text.length : nextBreak);
  if (prose === undefined) return [];
  if (!outdent) {
    const offset = Math.max(start, prose);
    return [{ start: offset, end: offset, replacement: PROSE_INDENT }];
  }
  const offset = start > 0 && text[start - 1] === PROSE_INDENT ? start - 1 : prose;
  return text[offset] === PROSE_INDENT ? [{ start: offset, end: offset + 1, replacement: '' }] : [];
}

function indentationChanges(text: string, start: number, end: number, outdent: boolean) {
  const firstLine = lineStart(text, start);
  const lastLine = lineStart(text, Math.max(start, end - 1));
  if (firstLine === lastLine) return singleIndent(text, start, firstLine, outdent);
  const changes: TextChange[] = [];
  for (let offset = firstLine; offset <= lastLine;) {
    const nextBreak = text.indexOf('\n', offset);
    const lineEnd = nextBreak === -1 ? text.length : nextBreak;
    const change = changeLine(text, offset, lineEnd, outdent);
    if (change) changes.push(change);
    if (offset === lastLine || nextBreak === -1) break;
    offset = nextBreak + 1;
  }
  return changes;
}

function offsetAfter(original: number, changes: readonly TextChange[]) {
  let updated = original;
  for (const { start, end, replacement } of changes) {
    if (start > original) break;
    updated += replacement.length - Math.min(end, original) + start;
  }
  return updated;
}

export function indentMarkdownTextarea(
  field: HTMLTextAreaElement,
  outdent: boolean,
  onFallback: (value: string) => void,
  limit?: number,
) {
  const { value, selectionStart, selectionEnd, selectionDirection } = field;
  const changes = indentationChanges(value, selectionStart, selectionEnd, outdent);
  if (changes.length === 0) return;
  const start = changes[0]!.start;
  const end = changes.at(-1)!.end;
  let replacement = '';
  let cursor = start;
  for (const change of changes) {
    replacement += value.slice(cursor, change.start) + change.replacement;
    cursor = change.end;
  }
  if (limit !== undefined && value.length - (end - start) + replacement.length > limit) return;
  field.setSelectionRange(start, end);
  // These native editing commands retain ordinary Undo and Redo in textareas.
  const command = replacement ? 'insertText' : 'delete';
  if (
    typeof document.execCommand !== 'function' ||
    !document.execCommand(command, false, replacement)
  ) {
    field.setRangeText(replacement, start, end);
    onFallback(field.value);
  }
  field.setSelectionRange(
    offsetAfter(selectionStart, changes),
    offsetAfter(selectionEnd, changes),
    selectionDirection,
  );
}
