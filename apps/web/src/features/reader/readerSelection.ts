// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Turn a browser selection into exact sentence offsets.
 * Scope: UTF-16 offsets within displayed sentence text and keyboard selection.
 * Does NOT belong: Persistence or passage offsets for the document editor.
 */

import type { IgnoreSelection } from '@/api/types';

/** Exclude the UI's skipped label and its leading space from the original text. */
function sentenceContents(element: HTMLElement): Range {
  const content = document.createRange();
  content.selectNodeContents(element);
  const beforeLabel = element.querySelector('[data-skipped-label]')?.previousSibling;
  if (beforeLabel) content.setEndBefore(beforeLabel);
  return content;
}

function textOffset(content: Range, node: Node, offset: number, length: number): number {
  const point = content.comparePoint(node, offset);
  if (point < 0) return 0;
  if (point > 0) return length;
  const prefix = content.cloneRange();
  prefix.setEnd(node, offset);
  return prefix.toString().length;
}

function selectedWithin(element: HTMLElement, range: Range): IgnoreSelection | null {
  if (!range.intersectsNode(element)) return null;
  const content = sentenceContents(element);
  const expectedText = content.toString();
  const start = textOffset(content, range.startContainer, range.startOffset, expectedText.length);
  const end = textOffset(content, range.endContainer, range.endOffset, expectedText.length);
  return end > start ? { index: Number(element.dataset.index), start, end, expectedText } : null;
}

export function selectedSentenceRanges(root: HTMLElement | null): IgnoreSelection[] {
  const selection = document.getSelection();
  if (!root || !selection || selection.isCollapsed || selection.rangeCount === 0) return [];
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return [];
  const candidates = range.commonAncestorContainer.parentElement?.closest('.reader-seg');
  const elements =
    candidates instanceof HTMLElement
      ? [candidates]
      : root.querySelectorAll<HTMLElement>('.reader-seg');
  const ranges: IgnoreSelection[] = [];
  for (const element of elements) {
    const chosen = selectedWithin(element, range);
    if (chosen) ranges.push(chosen);
  }
  return ranges;
}

/** Start with the nearest edge, then let the browser extend by character or word. */
export function extendSentenceSelection(element: HTMLElement, forward: boolean, byWord: boolean) {
  const selection = document.getSelection();
  if (!selection || typeof selection.modify !== 'function') return;
  if (!element.contains(selection.anchorNode)) {
    const caret = sentenceContents(element);
    caret.collapse(forward);
    selection.removeAllRanges();
    selection.addRange(caret);
  }
  selection.modify('extend', forward ? 'forward' : 'backward', byWord ? 'word' : 'character');
  // The browser queues its selectionchange event. Publish the app's keyboard change now so
  // a subsequent Tab and activation use the updated range.
  document.dispatchEvent(new Event('selectionchange'));
}
