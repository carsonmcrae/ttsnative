// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise document page-cleanup preferences and exact selection fallback.
 * Scope: Reader settings, API changes and feedback, legacy files and displayed page text.
 * Does NOT belong: PDF layout detection or constructing spoken text.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { PageCleanupSettings } from '@/api/pageCleanupQueries';
import { stylesKey } from '@/api/stylingQueries';
import type { IgnoredRange, IgnoredTextUpdate, SegmentOut } from '@/api/types';
import { documentDetail, json, mockApi, mockReaderApi, renderWithApp } from '@/test/render';
import { PageCleanup } from './PageCleanup';
import ReaderPage from './ReaderPage';

const book = documentDetail({ fileType: 'pdf', pageCount: 3 });
const readerPath = `/api/documents/${book.id}`;
const settingsPath = `${readerPath}/page-cleanup`;
const checkbox = 'Skip running headers, footers, and page numbers';
const lineInput = 'Additional header or footer text';
const saveLabel = 'Save PDF cleanup settings';
const defaults: PageCleanupSettings = {
  available: true,
  enabled: true,
  phrases: [],
  canMatchPhrases: true,
  detectedCount: 3,
  matchedCount: 0,
};

afterEach(() => {
  document.getSelection()?.removeAllRanges();
  vi.unstubAllGlobals();
});

it('opens the per-PDF controls and saves deduplicated complete lines without changing visible text', async () => {
  let finish!: () => void;
  const waitForSave = new Promise<void>((resolve) => {
    finish = resolve;
  });
  let finishOldRead!: () => void;
  const oldRead = new Promise<void>((resolve) => {
    finishOldRead = resolve;
  });
  let styleReads = 0;
  const freshStyles = { segments: [{ index: 1, skip: 'header' }] };
  const save = vi.fn(async (_url: URL, request: RequestInit) => {
    await waitForSave;
    return {
      ...defaults,
      ...(JSON.parse(String(request.body)) as Partial<PageCleanupSettings>),
      matchedCount: 2,
    };
  });
  const { calls } = mockReaderApi(book, {
    [`GET ${settingsPath}`]: defaults,
    [`PUT ${settingsPath}`]: save,
    [`GET ${readerPath}/styles`]: async () => {
      if (++styleReads === 1) {
        await oldRead;
        return { segments: [] };
      }
      return freshStyles;
    },
  });
  const user = userEvent.setup();
  const { queryClient } = renderWithApp(<ReaderPage />, {
    path: '/read/:documentId',
    route: `/read/${book.id}`,
  });
  await user.click(await screen.findByText('Reading settings', { exact: true }));
  const cleanup = within(await screen.findByRole('region', { name: 'PDF page cleanup' }));
  expect(await cleanup.findByRole('checkbox', { name: checkbox })).toBeChecked();
  const submit = cleanup.getByRole('button', { name: saveLabel });
  const form = submit.closest('form')!;
  expect(submit).toBeDisabled();
  fireEvent.submit(form);
  expect(save).not.toHaveBeenCalled();
  expect(cleanup.getByRole('status', { name: 'PDF cleanup status' })).toHaveTextContent(
    '3 automatically detected',
  );

  await user.click(cleanup.getByRole('textbox', { name: lineInput }));
  await user.paste(' Chapter 1 — The Lightkeeper \n\nChapter 1 — The Lightkeeper\nA Novel');
  await user.click(submit);
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(submit).toBeDisabled();
  fireEvent.submit(form);
  expect(save).toHaveBeenCalledOnce();
  await act(async () => finish());
  await waitFor(() =>
    expect(cleanup.getByRole('status', { name: 'PDF cleanup status' })).toHaveTextContent(
      'Saved. 3 automatically detected. 2 additional matches.',
    ),
  );
  expect(JSON.parse(String(save.mock.calls[0]?.[1].body))).toEqual({
    enabled: true,
    phrases: ['Chapter 1 — The Lightkeeper', 'A Novel'],
  });
  expect(calls.filter((call) => call.path === `${readerPath}/styles`)).toHaveLength(2);
  await act(async () => finishOldRead());
  expect(queryClient.getQueryData(stylesKey(book.id))).toEqual(freshStyles);
  expect(screen.getByRole('button', { name: 'Sentence 2. skipped' })).toBeVisible();
});

it('lets an older PDF read already detected details and explains the exact-selection fallback', async () => {
  const failure = () => json({ error: { code: 'busy', message: 'Please try again soon.' } }, 503);
  let reads = 0;
  let writes = 0;
  const onChanged = vi.fn();
  mockApi({
    [`GET ${settingsPath}`]: () =>
      ++reads === 1 ? failure() : { ...defaults, canMatchPhrases: false },
    [`PUT ${settingsPath}`]: () =>
      ++writes === 1 ? failure() : { ...defaults, enabled: false, canMatchPhrases: false },
  });
  const user = userEvent.setup();
  renderWithApp(<PageCleanup documentId={book.id} pdf onChanged={onChanged} />);
  expect(screen.getByText('Loading PDF page cleanup…')).toBeVisible();
  await user.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(await screen.findByText(/This PDF has no saved page-edge layout/)).toHaveTextContent(
    'Ignore in narration',
  );
  expect(screen.queryByRole('textbox', { name: lineInput })).toBeNull();
  const choice = screen.getByRole('checkbox', { name: checkbox });
  await user.click(choice);
  await user.click(screen.getByRole('button', { name: saveLabel }));
  expect(await screen.findByText('Please try again soon.')).toBeVisible();
  expect(choice).not.toBeChecked();
  await user.click(screen.getByRole('button', { name: saveLabel }));
  await waitFor(() =>
    expect(screen.getByRole('status', { name: 'PDF cleanup status' })).toHaveTextContent(
      'Saved. Page cleanup is off.',
    ),
  );
  expect(onChanged).toHaveBeenCalledOnce();
});

it('validates additional line count and length before changing narration', async () => {
  const { calls } = mockApi({ [`GET ${settingsPath}`]: defaults });
  renderWithApp(<PageCleanup documentId={book.id} pdf onChanged={vi.fn()} />);
  const user = userEvent.setup();
  const input = await screen.findByRole('textbox', { name: lineInput });
  await user.click(input);
  await user.paste(Array.from({ length: 11 }, (_, index) => `Chapter ${index}`).join('\n'));
  expect(screen.getByRole('button', { name: saveLabel })).toBeDisabled();
  expect(input).toHaveAccessibleDescription(/Enter up to 10 lines/);
  await user.clear(input);
  await user.paste('a'.repeat(161));
  expect(input).toHaveAccessibleDescription(/160 characters or fewer/);
  fireEvent.submit(input.closest('form')!);
  expect(calls.some(({ method, path }) => path === settingsPath && method === 'PUT')).toBe(false);
});

it('loads and saves the same per-book setting for marked Word headers and footers', async () => {
  const word = documentDetail({ fileType: 'docx' });
  const marked = { ...defaults, canMatchPhrases: false };
  const { calls } = mockReaderApi(word, {
    [`GET ${settingsPath}`]: marked,
    [`PUT ${settingsPath}`]: { ...marked, enabled: false },
    [`GET ${readerPath}/styles`]: { segments: [] },
  });
  const user = userEvent.setup();
  renderWithApp(<ReaderPage />, { path: '/read/:documentId', route: `/read/${word.id}` });
  const settings = await screen.findByText('Reading settings', { exact: true });
  expect(calls.some(({ path }) => path === settingsPath)).toBe(false);
  await user.click(settings);
  const region = within(await screen.findByRole('region', { name: 'Headers and footers' }));
  const skip = region.getByRole('checkbox', { name: 'Skip headers, footers, and page numbers' });
  expect(skip).toBeChecked();
  expect(region.queryByRole('textbox', { name: lineInput })).toBeNull();
  expect(region.getByRole('status', { name: 'Header and footer status' })).toHaveTextContent(
    '3 automatically detected.',
  );
  await user.click(skip);
  await user.click(region.getByRole('button', { name: 'Save header and footer settings' }));
  await waitFor(() =>
    expect(region.getByRole('status', { name: 'Header and footer status' })).toHaveTextContent(
      'Saved. Page cleanup is off.',
    ),
  );
  const save = calls.find(({ method, path }) => method === 'PUT' && path === settingsPath);
  expect(JSON.parse(String(save?.body))).toEqual({ enabled: false, phrases: [] });
});

it.each(['docx', 'md'])(
  'hides the automatic control for an unmarked %s and keeps exact manual ignores',
  async (fileType) => {
    const unmarked = documentDetail({ fileType });
    const texts = ['Chapter 1 — The Lightkeeper', 'The Lightkeeper waited.', 'Page 42 · proof'];
    const segments: SegmentOut[] = texts.map((text, index) => ({
      index,
      sectionIndex: 0,
      paragraphIndex: index,
      boundary: 'paragraph',
      kind: 'paragraph',
      text,
    }));
    let ranges: IgnoredRange[] = [];
    const updates: IgnoredTextUpdate[] = [];
    const { calls } = mockReaderApi(unmarked, {
      [`GET ${settingsPath}`]: {
        ...defaults,
        available: false,
        enabled: false,
        canMatchPhrases: false,
        detectedCount: 0,
      },
      [`GET ${readerPath}/sections/0`]: { sectionIndex: 0, segments },
      [`GET ${readerPath}/sections/0/characters`]: [],
      [`GET ${readerPath}/styles`]: { segments: [] },
      [`GET ${readerPath}/ignored-text`]: () => ({ ranges, revision: 'current' }),
      [`PUT ${readerPath}/ignored-text`]: (_url: URL, request: RequestInit) => {
        const next = JSON.parse(String(request.body)) as IgnoredTextUpdate;
        updates.push(next);
        ranges = [
          ...ranges,
          ...next.ranges.map(({ index, start, end }) => ({ index, start, end })),
        ];
        return { ranges, revision: 'current' };
      },
    });
    const view = renderWithApp(<ReaderPage />, {
      path: '/read/:documentId',
      route: `/read/${unmarked.id}`,
    });
    const user = userEvent.setup();
    await user.click(await screen.findByText('Reading settings', { exact: true }));
    await waitFor(() => expect(calls.some(({ path }) => path === settingsPath)).toBe(true));
    expect(screen.queryByRole('region', { name: 'Headers and footers' })).toBeNull();
    for (const [index, part] of [
      [0, 'The Lightkeeper'],
      [2, '42'],
    ] as const) {
      const text = texts[index]!;
      const element = await screen.findByRole('button', { name: text });
      const range = document.createRange();
      range.setStart(element.firstChild!, text.indexOf(part));
      range.setEnd(element.firstChild!, text.indexOf(part) + part.length);
      document.getSelection()!.removeAllRanges();
      document.getSelection()!.addRange(range);
      act(() => document.dispatchEvent(new Event('selectionchange')));
      await user.click(await screen.findByRole('button', { name: 'Ignore in narration' }));
      await waitFor(() =>
        expect(view.container.querySelectorAll('[data-ignored-text]')).toHaveLength(updates.length),
      );
    }
    expect(updates.map((update) => update.ranges[0]?.index)).toEqual([0, 2]);
    expect(screen.getByRole('button', { name: texts[1]! })).not.toHaveAccessibleDescription(
      /ignored in narration/i,
    );
  },
);
