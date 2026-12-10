// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Prove the Book Composer edits the same draft and uses the shared player.
 * Scope: Workspace state, organization, search, writing preferences and revision-aware preview.
 * Does NOT belong: Filesystem backups or inference.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, it } from 'vitest';
import {
  documentDetail,
  json,
  mockApi,
  preferences,
  readerRoutes,
  renderWithApp,
  voice,
} from '@/test/render';
import { CHAPTER_TEXT_LIMIT, type Manuscript } from './manuscriptData';
import { findInManuscript, replaceManuscriptText } from './manuscriptFind';
import ManuscriptsPage from './ManuscriptsPage';

const chapters = [
  { id: 'b'.repeat(32), title: 'Arrival', text: 'The **lantern** glowed. Another lantern rose.' },
  { id: 'c'.repeat(32), title: 'Departure', text: 'We carried a lantern to camp.' },
];
const manuscript = {
  id: 'a'.repeat(32),
  title: 'Field Notes',
  author: 'Mina Gray',
  chapters,
  updatedAt: '2026-11-01T12:00:00Z',
  createdAt: '2026-11-01T12:00:00Z',
  createdAtInferred: false,
  wordCount: 13,
  chapterCount: 2,
  revision: 1,
} satisfies Manuscript;
const base = '/api/manuscripts/' + manuscript.id;
const text = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Chapter text' });
const outline = () => screen.getByRole('navigation', { name: 'Manuscript outline' });
const details = () => screen.getByRole('complementary', { name: 'Composer details' });
const button = (name: string) => screen.getByRole('button', { name });

async function open(routes: Record<string, unknown> = {}) {
  const api = mockApi({
    ['GET ' + base]: manuscript,
    'GET /api/preferences': preferences,
    'GET /api/recovery/manuscripts': { enabled: false, manuscripts: [] },
    ...routes,
  });
  const app = renderWithApp(<ManuscriptsPage />, {
    path: '/write/:manuscriptId?',
    route: '/write/' + manuscript.id,
  });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('checkbox', { name: 'Autosave' }));
  return { ...api, ...app, user };
}

beforeAll(async () => {
  await import('./ManuscriptEditor');
});

afterEach(() => localStorage.clear());

it('retains draft text, source selection and one editor across workspace switches', async () => {
  const { user } = await open();
  await user.click(button('Markdown source'));
  const editor = text();
  fireEvent.change(editor, { target: { value: 'An unsaved draft under moonlight.' } });
  editor.setSelectionRange(3, 10);

  await user.click(button('Open writing workspace'));
  expect(text()).toBe(editor);
  expect(editor).toHaveValue('An unsaved draft under moonlight.');
  expect([editor.selectionStart, editor.selectionEnd]).toEqual([3, 10]);
  expect(outline()).toHaveTextContent('5 words');
  expect(details).toThrow();
  await user.click(button('Details'));
  expect(details()).toHaveTextContent('1 min');
  fireEvent.change(within(details()).getByLabelText('Manuscript title'), {
    target: { value: ' ' },
  });
  expect(screen.getByRole('heading', { name: 'Untitled manuscript' })).toBeVisible();
  fireEvent.change(within(details()).getByLabelText('Manuscript title'), {
    target: { value: manuscript.title },
  });
  await user.selectOptions(within(details()).getByLabelText('Page width'), 'narrow');
  expect(editor.closest('.writing-desk-text')).toHaveStyle('--writing-width: 52ch');
  await user.selectOptions(within(details()).getByLabelText('Typeface'), 'mono');
  expect(
    editor.closest<HTMLElement>('.writing-desk-text')?.style.getPropertyValue('--writing-font'),
  ).toBe('var(--font-mono)');

  await user.click(button('Details'));
  expect(details).toThrow();
  await user.click(button('Outline'));
  expect(outline).toThrow();
  await user.click(button('Details'));
  await user.click(button('Outline'));
  await user.click(button('Focus mode'));
  expect(button('Focus mode')).toHaveAttribute('aria-pressed', 'true');
  expect(outline).toThrow();
  expect(text()).toBe(editor);
  await user.click(button('Return to Writing Desk'));
  expect(text()).toBe(editor);
  expect([editor.selectionStart, editor.selectionEnd]).toEqual([3, 10]);
  expect(screen.getByText('Unsaved changes')).toBeVisible();
});

it('offers keyboard and drag organization and finds or replaces Markdown in either scope', async () => {
  const { user, calls } = await open({
    ['PUT ' + base]: { ...manuscript, revision: 2 },
  });
  await user.click(button('Open writing workspace'));
  const item = (index: number) => within(outline()).getAllByRole('listitem')[index]!;
  const transfer = { setData: () => undefined };
  fireEvent.dragOver(item(0), { dataTransfer: transfer });
  fireEvent.drop(item(0), { dataTransfer: transfer });
  fireEvent.dragStart(item(0), { dataTransfer: transfer });
  fireEvent.drop(item(0), { dataTransfer: transfer });
  expect(item(0)).toHaveTextContent('Arrival');
  fireEvent.dragStart(item(1), { dataTransfer: transfer });
  fireEvent.dragOver(item(0), { dataTransfer: transfer });
  fireEvent.drop(item(0), { dataTransfer: transfer });
  fireEvent.dragEnd(item(1), { dataTransfer: transfer });
  expect(item(0)).toHaveTextContent('Departure');
  await user.click(button('Move chapter up'));
  expect(item(0)).toHaveTextContent('Arrival');

  const find = async () => {
    await user.click(button('Find and replace'));
    return within(screen.getByRole('dialog', { name: 'Find and replace' }));
  };
  const bookSearch = await find();
  await user.type(bookSearch.getByLabelText('Text to find'), 'lantern');
  await user.click(bookSearch.getByRole('button', { name: 'Find matches' }));
  expect(bookSearch.getByRole('status')).toHaveTextContent('3 matches');
  await user.click(bookSearch.getByRole('button', { name: /Departure/ }));
  await waitFor(() => expect(text()).toHaveFocus());
  expect(text().value.slice(text().selectionStart, text().selectionEnd)).toBe('lantern');
  await user.keyboard('{Tab}');
  expect(text().value).toBe('We carried a \u2003lantern to camp.');
  await user.keyboard('{Shift>}{Tab}{/Shift}');
  expect(text().value).toBe('We carried a lantern to camp.');
  await user.click(within(outline()).getByRole('button', { name: /Departure/ }));
  await user.click(button('Visual editor'));

  const chapterSearch = await find();
  await user.selectOptions(chapterSearch.getByLabelText('Search in'), 'chapter');
  await user.type(chapterSearch.getByLabelText('Text to find'), 'lantern');
  await user.click(chapterSearch.getByRole('button', { name: 'Find matches' }));
  expect(chapterSearch.getByRole('status')).toHaveTextContent('1 match');
  await user.type(chapterSearch.getByLabelText('Replace with'), '$& lamp');
  await user.click(chapterSearch.getByRole('button', { name: 'Replace all matches' }));
  await user.click(button('Cancel'));
  await user.click(chapterSearch.getByRole('button', { name: 'Replace all matches' }));
  await user.click(button('Replace matches'));
  expect(text()).toHaveTextContent('We carried a $& lamp to camp.');
  await user.click(within(outline()).getByRole('button', { name: /Arrival/ }));
  expect(text().querySelector('strong')).toHaveTextContent('lantern');
  await user.click(button('Save draft'));
  await waitFor(() =>
    expect(calls.find(({ method }) => method === 'PUT')?.query.get('protect_previous')).toBe(
      'true',
    ),
  );
});

it('validates the chapter size before replacing any literal matches', async () => {
  const huge = { ...chapters[1]!, text: 'lantern' + ' '.repeat(CHAPTER_TEXT_LIMIT - 7) };
  const selected = [chapters[0]!, huge];
  expect(findInManuscript(selected, '')).toEqual([]);
  expect(findInManuscript(selected, 'Lantern')).toEqual([]);
  const windowsChapter = { ...chapters[0]!, text: 'Rain.\r\nA lantern.' };
  const [windowsMatch] = findInManuscript([windowsChapter], 'lantern');
  expect(windowsMatch?.selection).toEqual({ start: 8, end: 15 });
  expect(
    replaceManuscriptText(selected, findInManuscript(selected, 'lantern'), 'lantern', 'lamp post'),
  ).toEqual({ tooLong: 'Departure' });

  const { user } = await open({ ['GET ' + base]: { ...manuscript, chapters: selected } });
  await user.click(button('Open writing workspace'));
  await user.click(button('Find and replace'));
  await user.type(screen.getByLabelText('Text to find'), 'lantern');
  await user.click(button('Find matches'));
  await user.type(screen.getByLabelText('Replace with'), 'lamp post');
  await user.click(button('Replace all matches'));
  await user.click(button('Replace matches'));
  expect(screen.getByText(/Departure.*exceed the chapter limit/)).toBeVisible();
  await user.click(button('Close'));
  expect(button('Save draft')).toBeDisabled();
});

it('plays chapter and full-book previews through the app player and marks an old copy', async () => {
  const copy = documentDetail({
    id: 'd'.repeat(32),
    title: 'Field Notes — narration preview (rev. 1)',
  });
  const earlier = { ...manuscript, chapters: [{ ...chapters[0]!, text: '' }, chapters[1]!] };
  let fail = false;
  let deliver!: (document: typeof copy) => void;
  const { user, calls, media } = await open({
    ...readerRoutes(copy),
    ['GET ' + base]: earlier,
    ['POST ' + base + '/read']: () =>
      fail
        ? json({ error: { code: 'manuscript_changed', message: 'Reopen before previewing.' } }, 409)
        : new Promise<typeof copy>((resolve) => {
            deliver = resolve;
          }),
  });
  await user.click(button('Open writing workspace'));
  expect(button('Listen to saved chapter')).toBeDisabled();
  await user.click(button('Listen to saved manuscript'));
  await waitFor(() =>
    expect(button('Listen to saved manuscript')).toHaveAttribute('aria-busy', 'true'),
  );
  deliver(copy);
  expect(await screen.findByText('Preview uses saved version 1.')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Open preview in Reader' })).toHaveAttribute(
    'href',
    '/read/' + copy.id,
  );
  await waitFor(() => expect(media.play).toHaveBeenCalled());
  await user.click(within(outline()).getByRole('button', { name: /Departure/ }));
  fail = true;
  await user.click(button('Listen to saved chapter'));
  expect(await screen.findByText('Reopen before previewing.')).toBeVisible();
  fail = false;
  await user.click(button('Listen to saved chapter'));
  await waitFor(() =>
    expect(button('Listen to saved chapter')).toHaveAttribute('aria-busy', 'true'),
  );
  deliver(copy);
  await waitFor(() => expect(media.play).toHaveBeenCalledTimes(2));
  const previewCalls = calls.filter(({ path }) => path === base + '/read');
  expect(
    previewCalls.map(({ query }) => [
      query.get('expected_revision'),
      query.get('chapter_id'),
      query.get('authoring_preview'),
    ]),
  ).toEqual([
    ['1', null, 'true'],
    ['1', chapters[1]!.id, 'true'],
    ['1', chapters[1]!.id, 'true'],
  ]);
  await user.click(button('Markdown source'));
  fireEvent.change(text(), { target: { value: 'Another change while listening.' } });
  expect(screen.getByText(/Your latest changes are newer than this preview/)).toBeVisible();
  expect(button('Listen to saved chapter')).toBeDisabled();
});

it('listens in standard visual mode and saves before previewing a chosen chapter in source mode', async () => {
  const copy = documentDetail({ id: 'e'.repeat(32) });
  const { user, calls, media } = await open({
    ...readerRoutes(copy),
    ['POST ' + base + '/read']: copy,
    ['PUT ' + base]: { ...manuscript, revision: 2 },
  });
  await user.click(button('Listen to saved chapter'));
  await screen.findByText('Preview uses saved version 1.');
  expect(media.play).toHaveBeenCalled();
  await user.click(button('Open writing workspace'));
  await user.click(button('Markdown source'));
  fireEvent.change(text(), { target: { value: 'New text for the saved revision.' } });
  await user.selectOptions(screen.getByLabelText('Chapter to listen to'), chapters[1]!.id);
  await user.selectOptions(screen.getByLabelText('Start preview at'), 'text');
  await user.click(button('Save and listen'));
  expect(await screen.findByText('Preview uses saved version 2.')).toBeVisible();
  const requests = calls.filter(({ path }) => path === base + '/read');
  expect(
    requests.map(({ query }) => [query.get('chapter_id'), query.get('expected_revision')]),
  ).toEqual([
    [chapters[0]!.id, '1'],
    [chapters[1]!.id, '2'],
  ]);
});

it('keeps a failed save-and-listen draft and starts playback only after retry saves it', async () => {
  const copy = documentDetail({ id: 'e'.repeat(32) });
  let canSave = false;
  const { user, calls, media } = await open({
    ...readerRoutes(copy),
    ['POST ' + base + '/read']: copy,
    ['PUT ' + base]: () =>
      canSave
        ? { ...manuscript, revision: 2 }
        : json(
            { error: { code: 'storage_unavailable', message: 'Draft could not be saved.' } },
            503,
          ),
  });
  await user.click(button('Open writing workspace'));
  await user.click(button('Markdown source'));
  const draft = 'Do not lose this new paragraph.';
  fireEvent.change(text(), { target: { value: draft } });
  await user.click(button('Save and listen'));
  expect(await screen.findByText('Draft could not be saved.')).toBeVisible();
  expect(text()).toHaveValue(draft);
  expect(calls.some(({ path }) => path === base + '/read')).toBe(false);
  expect(media.play).not.toHaveBeenCalled();
  canSave = true;
  await user.click(button('Save and listen'));
  expect(await screen.findByText('Preview uses saved version 2.')).toBeVisible();
  await waitFor(() => expect(media.play).toHaveBeenCalledOnce());
});

it('listens to the remaining chapter after deleting the selected preview chapter', async () => {
  const copy = documentDetail({ id: 'e'.repeat(32) });
  const { user, calls } = await open({
    ...readerRoutes(copy),
    ['POST ' + base + '/read']: copy,
    ['PUT ' + base]: (_url: URL, request: RequestInit) => ({
      ...manuscript,
      ...JSON.parse(String(request.body)),
      revision: 2,
    }),
  });
  await user.selectOptions(screen.getByLabelText('Chapter to listen to'), chapters[1]!.id);
  await user.click(screen.getByRole('button', { name: /Departure/ }));
  await user.click(button('Remove chapter'));
  const confirmation = within(screen.getByRole('dialog', { name: 'Remove this chapter?' }));
  await user.click(confirmation.getByRole('button', { name: 'Remove chapter' }));
  await user.click(button('Save draft'));
  await waitFor(() => expect(button('Listen to saved chapter')).toBeEnabled());
  await user.click(button('Listen to saved chapter'));
  expect(await screen.findByText('Preview uses saved version 2.')).toBeVisible();
  expect(calls.find(({ path }) => path === base + '/read')?.query.get('chapter_id')).toBe(
    chapters[0]!.id,
  );
});

it('uses the alternate listening voice for a saved chapter preview', async () => {
  const copy = documentDetail({ id: 'e'.repeat(32) });
  const alternate = voice({ id: 'kokoro:bm_george', name: 'George', language: 'English (UK)' });
  const { user, calls } = await open({
    ...readerRoutes(copy),
    ['POST ' + base + '/read']: copy,
    'GET /api/voices': [voice(), alternate],
  });
  await user.click(await screen.findByRole('button', { name: /^Voice: Heart/ }));
  await user.click(screen.getByRole('option', { name: /George/ }));
  await user.click(button('Listen to saved chapter'));
  expect(await screen.findByText('Preview uses saved version 1.')).toBeVisible();
  await waitFor(() =>
    expect(
      calls.some(
        ({ path, query }) => path.includes('/audio') && query.get('voice') === alternate.id,
      ),
    ).toBe(true),
  );
});

it('starts at the heading when the saved chapter has no body text to skip to', async () => {
  const copy = documentDetail({ id: 'e'.repeat(32) });
  const audioPath = `/api/documents/${copy.id}/segments/0/audio`;
  const { user, calls, media } = await open({
    ...readerRoutes(copy),
    [`GET /api/documents/${copy.id}/sections/0`]: {
      sectionIndex: 0,
      segments: [
        {
          index: 0,
          sectionIndex: 0,
          paragraphIndex: 0,
          boundary: 'paragraph',
          kind: 'heading',
          text: 'Departure',
        },
      ],
    },
    ['POST ' + base + '/read']: copy,
  });
  await user.selectOptions(screen.getByLabelText('Start preview at'), 'text');
  await user.click(button('Listen to saved chapter'));
  await waitFor(() => expect(media.play).toHaveBeenCalledOnce());
  expect(calls.some(({ path }) => path === audioPath)).toBe(true);
});
