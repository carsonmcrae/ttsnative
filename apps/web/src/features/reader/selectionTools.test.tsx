// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify Reader selection controls track the native range and visible reading area.
 * Scope: Synchronous keyboard extension, wrapped positioning, scroll and viewport changes.
 * Does NOT belong: Saving individual narration or sound settings.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { mockReaderApi, renderWithApp } from '@/test/render';
import { openStyledReader, styledDoc as doc } from '@/test/styledReader';
import { selectedSentences, SelectionStyler } from './SentenceStyling';

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
});

it('updates the toolbar synchronously after extending the native range with the keyboard', async () => {
  openStyledReader();
  const target = await screen.findByText('Sentence 2.', { selector: '.reader-seg' });
  const selection = document.getSelection()!;
  const text = target.firstChild as Text;
  let start = text.length;
  const modify = vi.fn(() => {
    const range = selection.getRangeAt(0);
    start -= 1;
    range.setEnd(text, text.length);
    range.setStart(text, start);
  });
  Object.defineProperty(selection, 'modify', { value: modify, configurable: true });
  try {
    fireEvent.keyDown(target, { key: 'ArrowLeft', shiftKey: true });
    expect(screen.getByRole('button', { name: 'Voice & effect' })).toBeInTheDocument();
    fireEvent.keyDown(target, { key: 'ArrowLeft', shiftKey: true });
    expect(selection.toString()).toBe('2.');
    expect(modify).toHaveBeenCalledTimes(2);
  } finally {
    Reflect.deleteProperty(selection, 'modify');
    act(() => selection.removeAllRanges());
  }
});

it('publishes a forward word selection once a browser selection is available', async () => {
  openStyledReader();
  const target = await screen.findByText('Sentence 2.', { selector: '.reader-seg' });
  const selection = document.getSelection()!;
  const modify = vi.fn(() => selection.getRangeAt(0).setEnd(target.firstChild!, 'Sentence'.length));
  Object.defineProperty(selection, 'modify', { value: modify, configurable: true });
  const nextWord = { key: 'ArrowRight', shiftKey: true, ctrlKey: true };
  try {
    vi.spyOn(document, 'getSelection').mockReturnValueOnce(null);
    fireEvent.keyDown(target, nextWord);
    expect(modify).not.toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: 'Text selection tools' })).not.toBeInTheDocument();

    fireEvent.keyDown(target, nextWord);
    expect(modify).toHaveBeenCalledWith('extend', 'forward', 'word');
    expect(selection.toString()).toBe('Sentence');
    expect(screen.getByRole('button', { name: 'Fix pronunciation' })).toBeInTheDocument();
  } finally {
    Reflect.deleteProperty(selection, 'modify');
    act(() => selection.removeAllRanges());
  }
});

it('flips the wrapped toolbar and caps it inside the reader as the available space changes', async () => {
  mockReaderApi(doc);
  const root = createRef<HTMLDivElement>();
  const viewport = Object.assign(new EventTarget(), {
    offsetLeft: 0,
    offsetTop: 0,
    width: 390,
    height: 600,
  });
  vi.stubGlobal('visualViewport', viewport);
  let selected = new DOMRect(28, 140, 150, 58);
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
    configurable: true,
    value: () => selected,
  });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.tagName === 'MAIN') return new DOMRect(0, 85, 390, 360);
    if (this === root.current) return new DOMRect(16, -220, 358, 1200);
    return new DOMRect(0, 0, 240, Math.min(96, Number.parseFloat(this.style.maxHeight)));
  });
  renderWithApp(
    <main>
      <article>
        <div ref={root}>
          <span className="reader-seg" data-index="4">
            A <em>selection in the Reader.</em>
          </span>
        </div>
        <SelectionStyler
          documentId={doc.id}
          root={root}
          styles={new Map()}
          voiceId="kokoro:af_heart"
          onChanged={vi.fn()}
          onCorrectSpeaker={vi.fn()}
        />
      </article>
    </main>,
  );
  const range = document.createRange();
  range.selectNodeContents(screen.getByText('selection in the Reader.'));
  const selection = document.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  act(() => document.dispatchEvent(new Event('selectionchange')));
  const tools = await screen.findByRole('group', { name: 'Text selection tools' });
  expect(selectedSentences(root.current!)).toEqual([4]);
  expect(tools).toHaveStyle({ top: '206px', left: '144px', maxHeight: '344px' });

  const reader = screen.getByRole('main');
  const requestFrame = vi.spyOn(window, 'requestAnimationFrame');
  selected = new DOMRect(28, 350, 150, 34);
  fireEvent.scroll(reader);
  fireEvent.scroll(reader);
  expect(requestFrame).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(tools).toHaveStyle({ top: '246px' }));

  selected = new DOMRect(28, 95, 150, 90);
  viewport.height = 164;
  viewport.dispatchEvent(new Event('resize'));
  await waitFor(() => expect(tools).toHaveStyle({ top: '93px', maxHeight: '63px' }));
  expect(selection.toString()).toBe('selection in the Reader.');

  vi.stubGlobal('visualViewport', undefined);
  fireEvent.resize(window);
  await waitFor(() => expect(tools).toHaveStyle({ maxHeight: '344px' }));

  // A pending scroll can run after the browser clears the range but before selectionchange.
  vi.spyOn(document, 'getSelection').mockReturnValueOnce(null);
  fireEvent.scroll(reader);
  await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  expect(tools).toHaveStyle({ maxHeight: '344px' });

  const cancelFrame = vi.spyOn(window, 'cancelAnimationFrame');
  act(() => {
    reader.dispatchEvent(new Event('scroll'));
    selection.removeAllRanges();
    document.dispatchEvent(new Event('selectionchange'));
  });
  expect(cancelFrame).toHaveBeenCalled();
  expect(tools).not.toBeInTheDocument();
});
