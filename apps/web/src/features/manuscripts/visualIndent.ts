// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Indent an editable Writing Desk passage in a single undoable transaction.
 * Scope: Markdown-safe prose spacing and real list nesting.
 * Does NOT belong: Serializing or saving chapters.
 */
import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import type { Node as ProseMirrorNode, ResolvedPos } from '@tiptap/pm/model';
import { PROSE_INDENT } from '@/lib/markdownIndent';

function lineStart(position: ResolvedPos): number {
  const first = position.start();
  let start = first;
  position.parent.forEach((node, offset) => {
    if (node.type.name === 'hardBreak' && offset < position.parentOffset)
      start = first + offset + node.nodeSize;
  });
  return start;
}

function selectedLines(doc: ProseMirrorNode, from: number, to: number) {
  const starts: number[] = [];
  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) return;
    let start = pos + 1;
    const add = (end: number) => {
      if (end > start && end >= from && start < to) starts.push(start);
    };
    node.forEach((child, offset) => {
      if (child.type.name !== 'hardBreak') return;
      const end = pos + 1 + offset;
      add(end);
      start = end + child.nodeSize;
    });
    add(pos + 1 + node.content.size);
    return false;
  });
  return starts;
}

/** Keep a mark across a tab only when it continues on both sides of the insertion. */
function surroundingMarks(doc: ProseMirrorNode, position: number) {
  const { nodeBefore, nodeAfter } = doc.resolve(position);
  const after = nodeAfter?.marks ?? [];
  return nodeBefore?.marks.filter((mark) => mark.isInSet(after)) ?? [];
}

function caretPosition(doc: ProseMirrorNode, from: number, start: number, outdent: boolean) {
  if (!outdent) return from;
  const previous = from > start && doc.textBetween(from - 1, from) === PROSE_INDENT;
  return previous ? from - 1 : start;
}

export function indentVisualChapter(editor: Editor, outdent: boolean) {
  if (editor.isActive('listItem')) {
    const nested = outdent
      ? editor.commands.liftListItem('listItem')
      : editor.commands.sinkListItem('listItem');
    if (nested) return;
  }
  const { state } = editor;
  const { $from, $to, from, to } = state.selection;
  if (!$from.parent.isTextblock || !$to.parent.isTextblock) return;
  const start = lineStart($from);
  const sameLine = start === lineStart($to);
  const positions = sameLine
    ? [caretPosition(state.doc, from, start, outdent)]
    : selectedLines(state.doc, from, to);
  const transaction = closeHistory(state.tr);
  for (const position of positions.toReversed()) {
    if (!outdent) {
      const tab = state.schema.text(PROSE_INDENT, surroundingMarks(state.doc, position));
      transaction.insert(position, tab);
    } else if (state.doc.textBetween(position, position + 1) === PROSE_INDENT)
      transaction.delete(position, position + 1);
  }
  if (transaction.docChanged) editor.view.dispatch(transaction.scrollIntoView());
}
