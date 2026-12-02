// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep selected text and the active sentence attached to the reader's physical passages.
 * Scope: Browser ranges inside/outside the reader, repeated sentences and fallback positions.
 * Does NOT belong: Saving a revision over HTTP.
 */
import { describe, expect, it } from 'vitest';
import type { SectionContent, SectionOut, SegmentOut } from '@/api/types';
import { quoteFor, readerPassages, readerSelection, remapReadingPosition } from './readerPassages';

const segments: SegmentOut[] = ['One.', 'Two.', 'Three.', 'Four.'].map((text, index) => ({
  text,
  index,
  sectionIndex: 0,
  paragraphIndex: index === 3 ? 1 : 0,
  kind: 'paragraph',
  boundary: 'sentence',
}));
const section: SectionOut = { index: 0, title: 'Test', startSegment: 0, segmentCount: 4 };
const before: SectionContent = { sectionIndex: 0, segments };

describe('reader paragraph anchors', () => {
  it('rejects stale or cross-paragraph DOM selections and retains exact offsets for a selection starting at a sentence', () => {
    const root = document.createElement('div');
    root.innerHTML = segments
      .map((s) => '<span class="reader-seg" data-index="' + s.index + '">' + s.text + '</span>')
      .join(' ');
    const outside = document.createElement('span');
    outside.textContent = 'Elsewhere';
    document.body.append(root, outside);
    const chosen = document.getSelection()!;
    const passages = readerPassages(segments);
    const read = (indexes: number[]) => readerSelection(root, passages, indexes);
    function select(a: Node, left: number, b: Node, right: number) {
      const range = document.createRange();
      range.setStart(a, left);
      range.setEnd(b, right);
      chosen.removeAllRanges();
      chosen.addRange(range);
    }
    try {
      expect(read([])).toBeNull();
      expect(read([0])).toBeNull();
      select(outside.firstChild!, 0, outside.firstChild!, 2);
      expect(read([0])).toBeNull();
      const first = root.children[0]!.firstChild!,
        second = root.children[1]!.firstChild!,
        last = root.children[3]!.firstChild!;
      select(second, 0, second, 3);
      expect(quoteFor(read([1])!)).toEqual({ quote: 'Two', quoteOffset: 5 });
      select(first, 0, last, 2);
      expect(read([0, 3])).toBeNull();
      select(first, 0, first, 0);
      expect(read([0])).toBeNull();
      root.children[0]!.removeAttribute('data-index');
      expect(read([0])).toBeNull();
    } finally {
      chosen.removeAllRanges();
      root.remove();
      outside.remove();
    }
  });
  it('uses saved or nearby positions when an edited sentence or section is unavailable', () => {
    const move = (after: SectionContent | undefined, saved?: number) =>
      remapReadingPosition(1, section, section, before, after, saved);
    const rows = (...items: SegmentOut[]): SectionContent => ({ sectionIndex: 0, segments: items });
    const old = segments[1]!;
    expect(remapReadingPosition(1, undefined, section, before, before, 8)).toBe(8);
    expect(remapReadingPosition(1, section, undefined, before, before, undefined)).toBe(1);
    expect(move(rows({ ...old, index: 0 }, { ...old, index: 3 }))).toBe(3);
    expect(move(rows({ ...old, index: 4, text: 'Rewritten.' }), 7)).toBe(7);
    expect(move(rows({ ...old, index: 4, text: 'Rewritten.' }))).toBe(4);
    expect(move(rows({ ...old, index: 3, paragraphIndex: 8, text: 'Another paragraph.' }))).toBe(1);
    expect(move(rows())).toBe(1);
    expect(move(undefined, 5)).toBe(5);
  });
});
