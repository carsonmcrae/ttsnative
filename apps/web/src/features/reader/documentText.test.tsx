// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Cover interactions across render groups within a long reader paragraph.
 * Scope: Selection, sentence and word highlighting, line breaks, and keyboard navigation.
 * Does NOT belong: Audio events or the reader's section routing.
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { SegmentOut } from '@/api/types';
import { DocumentText } from './DocumentText';

it('keeps a long paragraph continuous as highlighting and keyboard focus cross groups', async () => {
  const segments = Array.from({ length: 34 }, (_, index): SegmentOut => ({
    index,
    sectionIndex: 0,
    paragraphIndex: 0,
    kind: 'paragraph',
    boundary: index === 31 ? 'line' : 'sentence',
    indentation: index === 0 ? 'indent' : null,
    text: `Verse line ${index + 1}.`,
  }));
  const onSelect = vi.fn();
  const bookmarked = new Set([32]);
  const text = (activeIndex: number, index: number) => (
    <DocumentText
      segments={segments}
      activeIndex={activeIndex}
      word={{ index, count: 2 }}
      bookmarked={bookmarked}
      autoScroll={false}
      onSelect={onSelect}
    />
  );
  const { container, rerender } = render(text(31, 0));
  const previous = screen.getByRole('button', { name: 'Verse line 32.' });
  const next = screen.getByRole('button', { name: 'Verse line 33.' });
  const untouched = screen.getByRole('button', { name: 'Verse line 1.' }).firstChild!;
  const selection = window.getSelection()!;
  selection.setBaseAndExtent(untouched, 0, untouched, 5);
  try {
    expect(previous.closest('p')).toBe(next.closest('p'));
    expect(previous.closest('p')).toHaveClass('indent-[1.5em]');
    expect(previous.parentElement?.querySelector('br')).not.toBeNull();
    expect(previous.querySelector('[data-active-word]')).toHaveTextContent('Verse');
    rerender(text(32, 1));
    expect(selection.anchorNode).toBe(untouched);
    expect(selection.toString()).toBe('Verse');
    expect(previous).toHaveAttribute('tabindex', '-1');
    expect(previous.querySelector('[data-active-word]')).toBeNull();
    expect(next).toHaveAttribute('aria-current', 'true');
    expect(next).toHaveAttribute('data-bookmarked', 'true');
    expect(next.querySelector('[data-active-word]')).toHaveTextContent('line');
    expect(container.querySelectorAll('[data-index][tabindex="0"]')).toHaveLength(1);
  } finally {
    selection.removeAllRanges();
  }
  previous.focus();
  await userEvent.setup().keyboard('{ArrowRight}{Enter}');
  expect(next).toHaveFocus();
  expect(onSelect).toHaveBeenCalledOnce();
  expect(onSelect).toHaveBeenCalledWith(32);
});
