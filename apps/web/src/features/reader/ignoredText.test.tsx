// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise selecting, displaying, restoring and refreshing exact narration exclusions.
 * Scope: Real DOM selections and book-scoped API requests against test fixtures.
 * Does NOT belong: Effective speech construction or audio quality.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { IgnoredRange, IgnoredTextUpdate, SegmentOut } from '@/api/types';
import { documentDetail, json, mockReaderApi, renderWithApp } from '@/test/render';
import { DocumentText } from './DocumentText';
import ReaderPage from './ReaderPage';
import { selectedSentenceRanges } from './readerSelection';

afterEach(() => {
  document.getSelection()?.removeAllRanges();
  vi.unstubAllGlobals();
});

const book = documentDetail();
const path = `/api/documents/${book.id}`;
const text = 'The book was on the 📚 shelf beside the book.';
const finalBook = text.lastIndexOf('book');
const segments: SegmentOut[] = [
  { index: 0, sectionIndex: 0, paragraphIndex: 0, boundary: 'sentence', kind: 'paragraph', text },
  {
    index: 1,
    sectionIndex: 0,
    paragraphIndex: 0,
    boundary: 'paragraph',
    kind: 'paragraph',
    text: '“Yes?”',
  },
];

function fixture(
  initial: IgnoredRange[] = [],
  refreshAfterSave?: Promise<void>,
  routes: NonNullable<Parameters<typeof mockReaderApi>[1]> = {},
) {
  let ranges = initial;
  let revision = 'first';
  let skipped = false;
  const updates: IgnoredTextUpdate[] = [];
  const fetch = mockReaderApi(book, {
    [`GET ${path}/sections/0`]: { sectionIndex: 0, segments },
    [`GET ${path}/styles`]: async () => {
      if (updates.length > 0) await refreshAfterSave;
      return { segments: skipped ? [{ index: 0, skip: 'manual' }] : [] };
    },
    [`GET ${path}/ignored-text`]: () => ({ ranges, revision }),
    [`PUT ${path}/ignored-text`]: (_url: URL, init: RequestInit) => {
      const update = JSON.parse(String(init.body)) as IgnoredTextUpdate;
      updates.push(update);
      const [first] = update.ranges;
      if (first?.start === 0 && first.end === text.length) skipped = update.ignored;
      else
        ranges = update.ignored
          ? update.ranges.map(({ index, start, end }) => ({ index, start, end }))
          : [];
      revision = 'updated';
      return { ranges, revision };
    },
    ...routes,
  });
  const view = renderWithApp(<ReaderPage />, {
    path: '/read/:documentId',
    route: `/read/${book.id}`,
  });
  return { ...view, ...fetch, updates, user: userEvent.setup() };
}

function select(startNode: Node, start: number, end: number, endNode = startNode) {
  const range = document.createRange();
  range.setStart(startNode, start);
  range.setEnd(endNode, end);
  const selection = document.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  act(() => document.dispatchEvent(new Event('selectionchange')));
}

it('ignores only the selected occurrence and leaves a keyboard restore action', async () => {
  const { container, user, calls, updates } = fixture();
  const sentence = await screen.findByRole('button', { name: text });
  select(sentence.firstChild!, finalBook, finalBook + 4);
  await user.click(await screen.findByRole('button', { name: 'Ignore in narration' }));
  expect(await screen.findByText('Selection ignored in narration.')).toBeInTheDocument();
  expect(updates).toEqual([
    {
      expectedRevision: 'first',
      sectionIndex: 0,
      ignored: true,
      ranges: [{ index: 0, start: finalBook, end: finalBook + 4, expectedText: text }],
    },
  ]);
  const omitted = container.querySelector('[data-ignored-text]');
  expect(omitted).toHaveTextContent('book');
  expect(omitted?.previousSibling?.textContent).toBe(text.slice(0, finalBook));
  expect(sentence.textContent).toBe(text);
  expect(sentence).toHaveAccessibleDescription(/Contains text ignored in narration/);
  expect(calls.filter((call) => call.path === `${path}/styles`)).toHaveLength(2);

  const list = screen.getByText('Ignored text (1)');
  list.focus();
  await user.keyboard('{Enter}');
  await user.tab();
  expect(
    screen.getByRole('button', { name: 'Read aloud again for “book” in sentence 1' }),
  ).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(await screen.findByText('Selection restored to narration.')).toBeInTheDocument();
  expect(container.querySelector('[data-ignored-text]')).toBeNull();
  expect(sentence).toHaveFocus();
  expect(updates[1]).toMatchObject({ expectedRevision: 'updated', ignored: false });
});

function ignoredFailure(message: string) {
  const response = json({ error: { code: 'ignored_text_failed', message } }, 500);
  response.headers.set('X-Error-ID', 'TTS-0123456789abcdef');
  return response;
}

function expectIgnoredReport(alert: HTMLElement) {
  const link = within(alert).getByRole<HTMLAnchorElement>('link', { name: 'Report on GitHub' });
  const url = new URL(link.href);
  expect(url.pathname).toBe('/carsonmcrae/ttsnative/issues/new');
  expect(url.searchParams.get('title')).toContain('TTS-0123456789abcdef');
}

it('reports a failed ignored-text query with the server reference and can retry', async () => {
  let fail = true;
  const { user } = fixture([], undefined, {
    [`GET ${path}/ignored-text`]: () =>
      fail ? ignoredFailure('Ignored text is unavailable.') : { ranges: [], revision: 'first' },
  });
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Ignored text could not be loaded');
  expectIgnoredReport(alert);
  fail = false;
  await user.click(within(alert).getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(alert).not.toBeInTheDocument());
  expect(screen.getByRole('button', { name: text })).toBeInTheDocument();
});

it('preserves the server error reference when a change to ignored text fails', async () => {
  const { user } = fixture([], undefined, {
    [`PUT ${path}/ignored-text`]: ignoredFailure('The change could not be saved.'),
  });
  const sentence = await screen.findByRole('button', { name: text });
  select(sentence.firstChild!, finalBook, finalBook + 4);
  await user.click(await screen.findByRole('button', { name: 'Ignore in narration' }));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('The change could not be saved.');
  expectIgnoredReport(alert);
  expect(sentence.querySelector('[data-ignored-text]')).toBeNull();
});

it('refreshes the reading text and its ignore revision after another device edits the selection', async () => {
  let stale = false;
  const replacement = text.replace('shelf', 'desk');
  const { user, calls } = fixture([], undefined, {
    [`GET ${path}/sections/0`]: () => ({
      sectionIndex: 0,
      segments: stale ? [{ ...segments[0], text: replacement }, segments[1]] : segments,
    }),
    [`GET ${path}/ignored-text`]: () => ({ ranges: [], revision: stale ? 'second' : 'first' }),
    [`PUT ${path}/ignored-text`]: () => {
      stale = true;
      return json(
        { error: { code: 'stale_ignore_selection', message: 'Select the changed text again.' } },
        409,
      );
    },
  });
  const sentence = await screen.findByRole('button', { name: text });
  select(sentence.firstChild!, finalBook, finalBook + 4);
  await user.click(await screen.findByRole('button', { name: 'Ignore in narration' }));
  expect(await screen.findByRole('button', { name: replacement })).toBeVisible();
  expect(await screen.findByText('Select the changed text again.')).toBeVisible();
  expect(
    calls.filter(({ method, path: url }) => method === 'GET' && url === path + '/ignored-text'),
  ).toHaveLength(2);
});

it('keeps exact UTF-16 boundaries when a selection crosses sentences and highlighted words', () => {
  localStorage.setItem('ltts.readingText', JSON.stringify({ highlight: 'words' }));
  const { container } = renderWithApp(
    <DocumentText
      segments={segments}
      activeIndex={0}
      word={{ index: 1, count: 9 }}
      ignored={new Map([[0, [{ index: 0, start: finalBook, end: finalBook + 4 }]]])}
      bookmarked={new Set()}
      autoScroll={false}
      onSelect={vi.fn()}
    />,
  );
  const first = container.querySelector('.reader-seg[data-index="0"]')!;
  const second = container.querySelector('.reader-seg[data-index="1"]')!;
  expect(first.textContent).toBe(text);
  expect(first.querySelector('[data-active-word]')).toHaveTextContent('book');
  const emojiOffset = text.indexOf('📚');
  const walk = document.createTreeWalker(first, NodeFilter.SHOW_TEXT);
  let consumed = 0;
  let emojiNode = walk.nextNode()!;
  while (consumed + emojiNode.textContent!.length <= emojiOffset) {
    consumed += emojiNode.textContent!.length;
    emojiNode = walk.nextNode()!;
  }
  select(emojiNode, emojiOffset - consumed, 2, second.firstChild!);
  expect(selectedSentenceRanges(container)).toEqual([
    { index: 0, start: emojiOffset, end: text.length, expectedText: text },
    { index: 1, start: 0, end: 2, expectedText: '“Yes?”' },
  ]);
  expect(selectedSentenceRanges(null)).toEqual([]);
});

it('preserves a newer selection while an earlier exclusion refreshes the reader', async () => {
  let finishRefresh = () => {};
  const refresh = new Promise<void>((resolve) => {
    finishRefresh = resolve;
  });
  const { user, updates } = fixture([], refresh);
  const sentence = await screen.findByRole('button', { name: text });
  const ignore = () => screen.getByRole('button', { name: 'Ignore in narration' });
  const first = text.indexOf('book');
  select(sentence.firstChild!, first, first + 4);
  const control = ignore();
  act(() => {
    control.click();
    control.click();
  });
  const tail = await waitFor(() => {
    const sibling = sentence.querySelector('[data-ignored-text]')?.nextSibling;
    expect(sibling).toBeDefined();
    return sibling!;
  });

  const offset = finalBook - first - 4;
  expect(updates).toHaveLength(1);
  select(tail, offset, offset + 4);
  expect(ignore()).toBeDisabled();
  await act(async () => finishRefresh());
  await waitFor(() => expect(ignore()).toBeEnabled());
  expect(document.getSelection()?.toString()).toBe('book');
  await user.click(ignore());
  await waitFor(() =>
    expect(updates[1]?.ranges).toEqual([
      { index: 0, start: finalBook, end: finalBook + 4, expectedText: text },
    ]),
  );
});

it('uses the existing sentence skip display for a whole selected sentence', async () => {
  const { user, container, updates } = fixture();
  const sentence = await screen.findByRole('button', { name: text });
  select(sentence.firstChild!, 0, text.length);
  await user.click(await screen.findByRole('button', { name: 'Ignore in narration' }));
  await waitFor(() => expect(sentence).toHaveAttribute('data-skipped', 'true'));
  expect(container.querySelector('[data-ignored-text]')).toBeNull();
  select(sentence.firstChild!, 0, text.length);
  await user.click(screen.getByRole('button', { name: 'Read aloud again' }));
  await waitFor(() => expect(sentence).toHaveAttribute('data-skipped', 'false'));
  expect(updates.at(-1)?.ranges).toEqual([
    { index: 0, start: 0, end: text.length, expectedText: text },
  ]);
});

it('restores only the selected part of a previously ignored span', async () => {
  const start = text.indexOf('📚');
  const { container, user, updates } = fixture([{ index: 0, start, end: text.length - 1 }]);
  const omitted = await waitFor(() => {
    const node = container.querySelector('[data-ignored-text]');
    expect(node).toBeInTheDocument();
    return node!;
  });
  select(omitted.firstChild!, 0, 2);
  const restore = screen.getByRole('button', { name: 'Read aloud again' });
  await user.click(restore);
  await waitFor(() =>
    expect(updates[0]).toMatchObject({
      ignored: false,
      ranges: [{ index: 0, start, end: start + 2, expectedText: text }],
    }),
  );
  expect(within(screen.getByRole('button', { name: text })).queryByText('skipped')).toBeNull();
});

it('offers distinct restore controls for repeated ignored text in one sentence', async () => {
  const firstBook = text.indexOf('book');
  const { user, updates } = fixture([
    { index: 0, start: firstBook, end: firstBook + 4 },
    { index: 0, start: finalBook, end: finalBook + 4 },
  ]);
  await user.click(await screen.findByText('Ignored text (2)'));
  expect(screen.getByRole('button', { name: /sentence 1, passage 1 of 2/ })).toBeVisible();
  await user.click(screen.getByRole('button', { name: /sentence 1, passage 2 of 2/ }));
  expect(await screen.findByText('Selection restored to narration.')).toBeVisible();
  expect(updates[0]).toMatchObject({
    ignored: false,
    ranges: [{ index: 0, start: finalBook, end: finalBook + 4, expectedText: text }],
  });
});

it('asks the reader to narrow an oversized selection without submitting changes', async () => {
  const chapter = Array.from({ length: 257 }, (_, index) => ({
    ...segments[0],
    index,
    text: `Example sentence ${index + 1}.`,
  }));
  const { updates } = fixture([], undefined, {
    [`GET ${path}/sections/0`]: { sectionIndex: 0, segments: chapter },
  });
  const first = await screen.findByRole('button', { name: 'Example sentence 1.' });
  const last = screen.getByRole('button', { name: 'Example sentence 257.' });
  select(first.firstChild!, 0, chapter[256]!.text.length, last.firstChild!);
  expect(await screen.findByText('Select up to 256 sentences at a time.')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Ignore in narration' })).not.toBeInTheDocument();
  expect(updates).toHaveLength(0);
});

it('does not offer restoration for a range whose sentence is missing', async () => {
  const { user, updates } = fixture([{ index: 8, start: 0, end: 4 }]);
  await user.click(await screen.findByText('Ignored text (1)'));
  expect(screen.queryByRole('button', { name: /Read aloud again/ })).toBeNull();
  expect(updates).toEqual([]);
});

it('refreshes only changed prepared clips and keeps an unaffected sentence playing', async () => {
  const { media, user, calls } = fixture();
  const current = await screen.findByRole('button', { name: text });
  const later = await screen.findByRole('button', { name: '“Yes?”' });
  const audioCounts = () =>
    [0, 1, 2, 3].map(
      (index) => calls.filter(({ path: url }) => url === `${path}/segments/${index}/audio`).length,
    );
  await user.click(current);
  await waitFor(() => expect(media.play).toHaveBeenCalledTimes(1));
  expect(audioCounts()).toEqual([1, 1, 1, 1]);

  select(later.firstChild!, 4, 5);
  await user.click(screen.getByRole('button', { name: 'Ignore in narration' }));
  expect(await screen.findByText('Selection ignored in narration.')).toBeInTheDocument();
  await waitFor(() => expect(audioCounts()).toEqual([1, 2, 1, 1]));
  expect(media.play).toHaveBeenCalledTimes(1);

  select(current.firstChild!, 4, 8);
  await user.click(screen.getByRole('button', { name: 'Ignore in narration' }));
  await waitFor(() => expect(media.play).toHaveBeenCalledTimes(2));
  expect(audioCounts()).toEqual([2, 2, 1, 1]);
});
