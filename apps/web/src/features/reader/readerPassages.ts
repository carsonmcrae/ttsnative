// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Reconstruct physical paragraphs and translate DOM selection offsets into text anchors.
 * Scope: The same sentence separators as the editor API and reliable anchors across highlighted
 *   word sub-elements, repeat text, line breaks and UTF-16 surrogate pairs.
 * Does NOT belong: Durable indexing, attachment recovery or the comment editor.
 */
import type { SectionContent, SectionOut, SegmentOut } from '@/api/types';
import { toBlocks } from './DocumentText';

export interface Passage {
  index: number;
  first: number;
  text: string;
  segments: readonly SegmentOut[];
}

export interface PassageSelection {
  passage: Passage;
  start: number;
  end: number;
}

const breakAfter = (segment: SegmentOut) => (segment.boundary === 'line' ? '\n' : ' ');

export function readerPassages(segments: readonly SegmentOut[]): Passage[] {
  return toBlocks(segments).map(({ key, segments: rows }) => ({
    index: key,
    first: rows[0]!.index,
    text: rows
      .map((row, i) => (i === rows.length - 1 ? row.text : row.text + breakAfter(row)))
      .join(''),
    segments: rows,
  }));
}

function selectionOffset(
  range: Range,
  text: Element,
  length: number,
  edge: 'start' | 'end',
): number {
  const node = edge === 'start' ? range.startContainer : range.endContainer;
  const offset = edge === 'start' ? range.startOffset : range.endOffset;
  const before = document.createRange();
  before.selectNodeContents(text);
  before.setEnd(node, offset);
  if (before.collapsed) return 0;
  return Math.min(before.toString().length, length);
}

/** A selected range belongs to one physical paragraph. Offsets here are UTF-16 for textarea. */
export function readerSelection(
  root: HTMLElement,
  passages: readonly Passage[],
  indexes: readonly number[],
): PassageSelection | null {
  const first = indexes[0];
  const last = indexes.at(-1);
  const selection = document.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : undefined;
  const passage = passages.find(({ segments }) => segments.some(({ index }) => index === first));
  if (!passage || !range || !root.contains(range.commonAncestorContainer)) return null;
  return selectedRange(root, passage, range, first, last);
}

function selectedRange(
  root: HTMLElement,
  passage: Passage,
  range: Range,
  first: number | undefined,
  last: number | undefined,
): PassageSelection | null {
  let offset = 0;
  let start = 0;
  for (const segment of passage.segments) {
    const segmentOffset = offset;
    offset += segment.text.length + breakAfter(segment).length;
    if (segment.index !== first && segment.index !== last) continue;
    const text = root.querySelector('.reader-seg[data-index="' + segment.index + '"]');
    if (!text) return null;
    if (segment.index === first)
      start = segmentOffset + selectionOffset(range, text, segment.text.length, 'start');
    if (segment.index === last) {
      const end = segmentOffset + selectionOffset(range, text, segment.text.length, 'end');
      return end > start ? { passage, start, end } : null;
    }
  }
  // The end belonged to a different physical paragraph.
  return null;
}

export function quoteFor({ passage, start, end }: PassageSelection) {
  return {
    quote: passage.text.slice(start, end),
    quoteOffset: Array.from(passage.text.slice(0, start)).length,
  };
}

/** Prefer the same sentence and paragraph. If it was rewritten, keep a nearby position. */
export function remapReadingPosition(
  position: number,
  section: SectionOut | undefined,
  updated: SectionOut | undefined,
  before: SectionContent | undefined,
  after: SectionContent | undefined,
  savedPosition: number | undefined,
): number {
  if (!section || !updated) return savedPosition ?? position;
  const relative = position - section.startSegment;
  const old = before?.segments[relative];
  if (old && after) {
    const paragraph = after.segments.filter((item) => item.paragraphIndex === old.paragraphIndex);
    const exact = paragraph.filter((item) => item.text === old.text);
    if (exact.length === 1) return exact[0]!.index;
    if (after.segments[relative]?.text === old.text) return after.segments[relative].index;
    if (savedPosition !== undefined) return savedPosition;
    const start = paragraph[0]?.index;
    if (start !== undefined) return start;
  }
  return savedPosition ?? updated.startSegment + Math.min(relative, updated.segmentCount - 1);
}
