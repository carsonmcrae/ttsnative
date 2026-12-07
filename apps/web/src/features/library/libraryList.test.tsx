// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Tests for the library list: the toolbar, selection and bulk actions, and the cards.
 * Scope: Title and counts, searching and the filter selects, an empty search or filter and clearing
 *   it, an empty view, Select mode with checkboxes and the bulk bar (favorite all, open each dialog,
 *   done), cards with cover or icon, author and type, tags and their overflow, the favorite star,
 *   the card menu and dragging a card.
 * Does NOT belong: The dialogs themselves (organize.test.tsx) or the rail (libraryRail.test.tsx).
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DocumentSummary } from '@/api/types';
import * as host from '@/features/lan/LanIndicator';
import { documentDetail, mockApi, renderWithApp } from '@/test/render';
import { LibraryList } from './LibraryList';
import { ALL, DOCUMENT_DRAG_TYPE } from './views';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const summary = (
  title: string,
  overrides: Partial<DocumentSummary> = {},
  shelf: Partial<DocumentSummary['shelf']> = {},
): DocumentSummary => ({
  ...documentDetail({
    id: title.length.toString(16).padStart(32, '0'),
    title,
    createdAt: '2026-10-01T00:00:00+00:00',
    ...overrides,
  }),
  shelf: { ...documentDetail().shelf, ...shelf },
});

const books = [
  summary('Wardens of Time', { author: 'Mira Vale', filename: 'wardens.pdf' }, {
    favorite: true,
    documentType: 'novel',
    genres: ['fantasy'],
    tags: ['Evening', 'Long', 'Epic', 'Dragons'],
  }),
  summary('Atlas 10', { filename: null, fileType: 'txt', pageCount: null, sectionCount: 1, estimatedSeconds: 35, progress: null }, { genres: ['science'] }),
  summary('Atlas 9', { filename: 'notes-on-maps.docx', hasCover: true, progress: { segmentIndex: 1, voiceId: null, updatedAt: '2026-10-02T00:00:00+00:00', percent: 100 } }, { tags: ['Maps'] }),
]; // prettier-ignore

const included = summary('The Time Machine', {
  fileType: 'epub',
  bundledWorkId: 'the-time-machine',
  retainedSourceBytes: 2048,
});
const carol = summary('A Christmas Carol', {
  fileType: 'epub',
  bundledWorkId: 'a-christmas-carol',
  retainedSourceBytes: 4096,
});
const catalogWork = (doc: DocumentSummary, downloaded = true) => ({
  workId: doc.bundledWorkId,
  title: doc.title,
  documentId: doc.id,
  bundled: false,
  downloaded,
  downloadRequired: !downloaded,
  fileBytes: 4096,
  downloadedBytes: downloaded ? 4096 : 0,
  libraryBytes: doc.retainedSourceBytes,
});
const settings = { enabled: true, downloadedCount: 1, downloadedBytes: 4096 };

function renderList(documents: DocumentSummary[] = books, total = documents.length) {
  const view = renderWithApp(
    <LibraryList documents={documents} view={ALL} folders={[]} collections={[]} total={total} />,
    { path: '/library', route: '/library' },
  );
  return { user: userEvent.setup(), ...view };
}

const titles = () =>
  within(screen.getByRole('list'))
    .getAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent);

describe('Library list', () => {
  it('searches and filters, and clears an empty result', async () => {
    mockApi({});
    const { user } = renderList();
    expect(screen.getByRole('heading', { level: 2, name: 'All documents' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('3 documents');
    const search = screen.getByRole('searchbox', { name: 'Search your library' });
    const refinements = screen.getByRole('button', { name: 'Filters & sort' });
    expect(refinements).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('combobox', { name: 'Genre' })).not.toBeInTheDocument();
    await user.type(search, 'maps');
    expect(titles()).toEqual(['Atlas 9']);
    expect(screen.getByRole('status')).toHaveTextContent('1 of 3');
    expect(refinements).toHaveAccessibleName('Filters & sort');
    await user.clear(search);
    await user.type(search, 'dragons');
    expect(titles()).toEqual(['Wardens of Time']); // a tag
    await user.clear(search);
    await user.type(search, 'nothing');
    expect(screen.getByText('No documents match “nothing”.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(titles()).toHaveLength(3);
    refinements.focus();
    await user.keyboard('{Enter}');
    expect(refinements).toHaveAttribute('aria-expanded', 'true');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Genre' }), 'science');
    expect(titles()).toEqual(['Atlas 10']);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Type' }), 'novel');
    expect(screen.getByText('No documents match these filters.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Progress' }), 'finished');
    expect(titles()).toEqual(['Atlas 9']);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'title');
    expect(localStorage.getItem('ltts.librarySort')).toBe('title');
    await user.click(refinements);
    expect(refinements).toHaveAccessibleName('Filters & sort, 2 active');
    expect(refinements).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('combobox', { name: 'Sort by' })).not.toBeInTheDocument();
    expect(titles()).toEqual(['Atlas 9']);
    await user.click(refinements);
    expect(screen.getByRole('combobox', { name: 'Progress' })).toHaveValue('finished');
    expect(screen.getByRole('combobox', { name: 'Sort by' })).toHaveValue('title');
  });

  it('shows a view count against the total and an empty view', () => {
    mockApi({});
    renderList(books.slice(0, 1), 3);
    expect(screen.getByText('1 of 3')).toBeInTheDocument();
    renderList([], 3);
    expect(screen.getByText('No documents yet')).toBeInTheDocument();
  });

  it('offers no search, filters or selection for a single document', () => {
    mockApi({});
    renderList(books.slice(0, 1));
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Select' })).not.toBeInTheDocument();
  });

  it('describes each card: cover or icon, author, type, tags, progress', () => {
    mockApi({});
    renderList();
    const list = screen.getByRole('list');
    expect(within(list).getByText('Mira Vale · Novel')).toBeInTheDocument();
    expect(within(list).getAllByText(/^PDF · /)).toHaveLength(2);
    expect(within(list).getByText('Text · 2.3 MB · 1 section · < 1 min listen')).toBeVisible();
    const tags = within(list).getAllByLabelText('Tags')[0] as HTMLElement;
    expect(
      within(tags)
        .getAllByText(/./)
        .map((badge) => badge.textContent),
    ).toEqual(['Evening', 'Long', 'Epic', '+1']);
    expect(within(list).getAllByText('New')).toHaveLength(2); // no progress yet
    expect(within(list).getByText('100%')).toBeInTheDocument();
    const [finished] = within(list)
      .getAllByRole('listitem')
      .filter((card) => within(card).queryByRole('link', { name: 'Atlas 9' }));
    expect(within(finished as HTMLElement).getByRole('time')).toHaveAttribute(
      'datetime',
      '2026-10-02T00:00:00+00:00',
    );
    const [cover] = within(list)
      .getAllByRole('presentation', { hidden: true })
      .filter((e) => e.tagName === 'IMG');
    expect(cover).toHaveAttribute('src', `/api/documents/${books[2]?.id}/cover`);
  });

  it('shows a source language in the card byline when the book declares one', () => {
    mockApi({});
    renderList([
      summary('Imported novel', { fileType: 'fb2', author: 'Mira Vale', language: 'ru' }),
      summary('Imported short notes', { fileType: 'mobi', language: 'Literary Scots' }),
      summary('Unknown language', { fileType: 'fb2', language: 'zz' }),
    ]);
    expect(screen.getByText('Mira Vale · Russian')).toBeVisible();
    expect(screen.getByText('Literary Scots')).toBeVisible();
    expect(screen.getByText('zz')).toBeVisible();
  });

  it('updates the relative date when filtering keeps the same card visible', async () => {
    mockApi({});
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-10-02T12:00:00Z'));
      renderList();
      const link = screen.getByRole('link', { name: 'Atlas 9' });
      const card = link.closest('li') as HTMLLIElement;
      expect(within(card).getByRole('time')).toHaveTextContent('Today');

      vi.setSystemTime(new Date('2026-10-03T12:00:00Z'));
      fireEvent.change(screen.getByRole('searchbox', { name: 'Search your library' }), {
        target: { value: 'Atlas 9' },
      });

      await waitFor(() =>
        expect(within(screen.getByRole('list')).getByRole('listitem')).toBe(card),
      );
      expect(within(card).getByRole('link', { name: 'Atlas 9' })).toBe(link);
      expect(within(card).getByText('100%')).toBeInTheDocument();
      expect(within(card).getByRole('time')).toHaveTextContent('Yesterday');
    } finally {
      vi.useRealTimers();
    }
  });

  it('toggles a favorite from the star and drags a card', async () => {
    const { calls } = mockApi({
      'PUT /api/documents/': (url: URL) => ({
        ...books[1],
        shelf: { ...books[1]?.shelf, favorite: !url.pathname.includes('nothing') },
      }),
    });
    const { user } = renderList();
    await user.click(screen.getByRole('button', { name: 'Remove Wardens of Time from favorites' }));
    await user.click(screen.getByRole('button', { name: 'Add Atlas 10 to favorites' }));
    await waitFor(() => expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(2));
    expect(calls.filter((c) => c.method === 'PUT').map((c) => c.body)).toEqual([
      '{"favorite":false}',
      '{"favorite":true}',
    ]);
    const setData = vi.fn();
    const [card] = screen.getAllByRole('listitem');
    fireEvent.dragStart(card as HTMLElement, { dataTransfer: { setData, effectAllowed: '' } });
    expect(setData).toHaveBeenCalledWith(DOCUMENT_DRAG_TYPE, books[0]?.id);
  });

  it('selects documents and acts on them together', async () => {
    const { calls } = mockApi({
      'POST /api/library/organize': () =>
        books.map((doc) => ({ ...doc, shelf: { ...doc.shelf, favorite: true } })),
    });
    const { user } = renderList();
    await user.click(screen.getByRole('button', { name: 'Select' }));
    const toolbar = screen.getByRole('toolbar', { name: 'Selected documents' });
    expect(toolbar).toHaveTextContent('0 selected');
    expect(within(toolbar).getByRole('button', { name: 'Move to folder…' })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Select Wardens of Time' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Atlas 10' }));
    expect(toolbar).toHaveTextContent('2 selected');
    await user.click(screen.getByRole('checkbox', { name: 'Select Atlas 10' }));
    expect(toolbar).toHaveTextContent('1 selected');
    expect(within(toolbar).getByRole('button', { name: 'Remove favorite' })).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Select Atlas 10' }));
    await user.click(within(toolbar).getByRole('button', { name: 'Favorite' }));
    await waitFor(() =>
      expect(calls.find((c) => c.path === '/api/library/organize')?.body).toBe(
        `{"documentIds":["${books[0]?.id}","${books[1]?.id}"],"favorite":true}`,
      ),
    );
    await user.click(within(toolbar).getByRole('button', { name: 'Move to folder…' }));
    expect(
      await screen.findByRole('dialog', { name: 'Move these 2 documents' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(within(toolbar).getByRole('button', { name: 'Collections…' }));
    expect(
      await screen.findByRole('dialog', { name: 'Collections for these 2 documents' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(within(toolbar).getByRole('button', { name: 'Edit details…' }));
    expect(
      await screen.findByRole('dialog', { name: 'Details of 2 documents' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(toolbar).toHaveTextContent('2 selected'); // cancelling keeps the selection
    await user.click(within(toolbar).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Select' })); // the button toggles too
    expect(screen.getByRole('toolbar', { name: 'Selected documents' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Select' }));
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
  });

  it('deletes the selected documents together, which ends selecting', async () => {
    const { calls } = mockApi({ 'DELETE /api/documents/': new Response(null, { status: 204 }) });
    const { user } = renderList();
    await user.click(screen.getByRole('button', { name: 'Select' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Wardens of Time' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Atlas 10' }));
    const toolbar = screen.getByRole('toolbar', { name: 'Selected documents' });
    await user.click(within(toolbar).getByRole('button', { name: 'Delete…' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete 2 documents?' });
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), {
      timeout: 4000,
    });
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(2);
  });

  it('opens a card’s menu actions', async () => {
    mockApi({ 'DELETE /api/documents/': new Response(null, { status: 204 }) });
    const { user } = renderList();
    await user.click(screen.getByRole('button', { name: 'Options for Atlas 10' }));
    await user.click(await screen.findByRole('button', { name: 'Move to folder…' }));
    const move = await screen.findByRole('dialog', { name: 'Move this document' });
    expect(within(move).getByRole('radio', { name: 'No folder' })).toBeChecked(); // it has none yet
    await user.click(within(move).getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Options for Atlas 10' }));
    await user.click(await screen.findByRole('button', { name: 'Edit details…' }));
    expect(
      await screen.findByRole('dialog', { name: 'Details of “Atlas 10”' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Options for Atlas 10' }));
    await user.click(await screen.findByRole('button', { name: 'Delete…' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete this document?' });
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('removes one included book and its download after confirmation and refreshes book storage', async () => {
    const { calls } = mockApi({
      'GET /api/library/works': [catalogWork(included)],
      'GET /api/library/works/settings': settings,
      'DELETE /api/documents/': new Response(null, { status: 204 }),
    });
    const { user, queryClient } = renderList([included]);
    expect(await screen.findByText('4.0 KB cached EPUB')).toBeVisible();
    expect(screen.getByText(/^EPUB · 2.0 KB retained original/)).toBeVisible();
    const storageKey = ['storage', 'overview'];
    queryClient.setQueryData(storageKey, {});
    const menu = screen.getByRole('button', { name: 'Options for The Time Machine' });
    await user.click(menu);
    await user.click(screen.getByRole('button', { name: 'Remove from library…' }));
    const dialog = screen.getByRole('dialog', { name: 'Remove this book from your library?' });
    expect(calls.some(({ method }) => method === 'DELETE')).toBe(false);
    await user.click(within(dialog).getByRole('button', { name: 'Remove from library' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const request = calls.find(({ method }) => method === 'DELETE');
    expect(request?.path).toBe(`/api/documents/${included.id}`);
    expect(request?.query.get('removeDownload')).toBe('true');
    expect(queryClient.getQueryState(storageKey)?.isInvalidated).toBe(true);
    for (const path of ['/api/library/works', '/api/library/works/settings']) {
      expect(calls.filter((call) => call.path === path)).toHaveLength(2);
    }
  });

  it('reports a legacy included book without a saved EPUB and keeps removal off a paired device', async () => {
    vi.spyOn(host, 'onThisComputer').mockReturnValue(false);
    mockApi({
      'GET /api/library/works': [catalogWork(included), catalogWork(carol, false)],
      'GET /api/library/works/settings': settings,
      'GET /api/lan/device': { paired: true, name: 'Kitchen tablet' },
    });
    const { user } = renderList([{ ...included, retainedSourceBytes: 0 }, carol, ...books]);
    expect(screen.getByText(/^EPUB · 0 B retained original/)).toBeVisible();
    expect(await screen.findByText('4.0 KB cached EPUB')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Options for The Time Machine' }));
    expect(screen.getByRole('button', { name: 'Edit details…' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Remove from library…' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete…' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove download…' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Options for Wardens of Time' }));
    expect(screen.queryByRole('button', { name: 'Delete…' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Select' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select The Time Machine' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select A Christmas Carol' }));
    const toolbar = within(screen.getByRole('toolbar', { name: 'Selected documents' }));
    expect(toolbar.getByRole('button', { name: 'Export audio…' })).toBeEnabled();
    for (const name of ['Remove downloads…', 'Download again…', 'Remove from library…']) {
      expect(toolbar.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  it('keeps ordinary document deletion for the legacy authenticated browser', async () => {
    vi.spyOn(host, 'onThisComputer').mockReturnValue(false);
    const { calls } = mockApi({
      'GET /api/lan/device': { paired: false, name: null },
      'GET /api/library/works': [catalogWork(included)],
      'GET /api/library/works/settings': settings,
      'DELETE /api/documents/': new Response(null, { status: 204 }),
    });
    const { user } = renderList([included, ...books]);
    await user.click(screen.getByRole('button', { name: 'Options for The Time Machine' }));
    expect(screen.queryByRole('button', { name: 'Remove from library…' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Options for Wardens of Time' }));
    await user.click(await screen.findByRole('button', { name: 'Delete…' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete this document?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const ordinary = books.find((document) => document.title === 'Wardens of Time');
    const request = calls.find(({ method }) => method === 'DELETE');
    expect(request?.path).toBe(`/api/documents/${ordinary?.id}`);
    expect(request?.query.has('removeDownload')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Select' }));
    const toolbar = within(screen.getByRole('toolbar', { name: 'Selected documents' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Wardens of Time' }));
    expect(toolbar.getByRole('button', { name: 'Delete…' })).toBeEnabled();
    await user.click(screen.getByRole('checkbox', { name: 'Select The Time Machine' }));
    expect(toolbar.queryByRole('button', { name: /Delete|Remove from library/ })).toBeNull();
  });

  it('offers bulk redownload for the selected uncached edition only', async () => {
    const { calls } = mockApi({
      'GET /api/library/works': [catalogWork(included, false), catalogWork(carol, true)],
      'GET /api/library/works/settings': settings,
      'POST /api/library/works/the-time-machine/open': included,
    });
    const { user } = renderList([included, carol]);
    await screen.findByText('4.0 KB to download');
    await user.click(screen.getByRole('button', { name: 'Select' }));
    for (const title of [included.title, carol.title]) {
      await user.click(screen.getByRole('checkbox', { name: `Select ${title}` }));
    }
    await user.click(screen.getByRole('button', { name: 'Download again…' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Download again?' }));
    expect(dialog.getByText(/Download 4.0 KB/)).toHaveTextContent(included.title);
    await user.click(dialog.getByRole('button', { name: 'Download again' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(calls.filter(({ method }) => method === 'POST').map(({ path }) => path)).toEqual([
      '/api/library/works/the-time-machine/open',
    ]);
  });

  it('clears only the selected book caches and restores one original without replacing the book', async () => {
    const cached = new Set([included.bundledWorkId, carol.bundledWorkId]);
    const { calls } = mockApi({
      'GET /api/library/works': () =>
        [included, carol].map((doc) => catalogWork(doc, cached.has(doc.bundledWorkId))),
      'GET /api/library/works/settings': settings,
      'DELETE /api/library/works/downloads': (url: URL) => {
        cached.delete(url.searchParams.get('workId'));
        return settings;
      },
      'POST /api/library/works/the-time-machine/open': () => {
        cached.add(included.bundledWorkId);
        return included;
      },
    });
    const { user } = renderList([included, carol, ...books]);
    expect(await screen.findAllByText('4.0 KB cached EPUB')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Select' }));
    for (const title of ['The Time Machine', 'A Christmas Carol', 'Wardens of Time']) {
      await user.click(screen.getByRole('checkbox', { name: `Select ${title}` }));
    }
    await user.click(screen.getByRole('button', { name: 'Remove downloads…' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Remove downloads?' }));
    expect(dialog.getByText(/Remove 8.0 KB/)).toHaveTextContent('2 included books');
    await user.click(dialog.getByRole('button', { name: 'Remove downloads' }));
    expect(await screen.findAllByText('4.0 KB to download')).toHaveLength(2);
    expect(
      calls
        .filter(({ method }) => method === 'DELETE')
        .map(({ path, query }) => [path, query.get('workId')]),
    ).toEqual([
      ['/api/library/works/downloads', included.bundledWorkId],
      ['/api/library/works/downloads', carol.bundledWorkId],
    ]);
    await user.click(screen.getByRole('button', { name: 'Done' }));
    await user.click(screen.getByRole('button', { name: 'Options for The Time Machine' }));
    await user.click(screen.getByRole('button', { name: 'Download again…' }));
    const restore = within(screen.getByRole('dialog', { name: 'Download again?' }));
    expect(restore.getByText(/Download 4.0 KB/)).toHaveTextContent('Your library copy');
    await user.click(restore.getByRole('button', { name: 'Download again' }));
    expect(await screen.findByText('4.0 KB cached EPUB')).toBeVisible();
    expect(calls.find(({ method }) => method === 'POST')?.query.get('refreshDownload')).toBe(
      'true',
    );
    expect(screen.getByRole('link', { name: included.title })).toHaveAttribute(
      'href',
      `/read/${included.id}`,
    );
  });
});
