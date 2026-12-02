// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify that Exports shows and organizes prepared document downloads.
 * Scope: Document history states, search, pagination, and navigation from an export entry.
 * Does NOT belong: Testing document generation, filesystem downloads, or server persistence.
 */
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportKeys } from '@/api/exportQueries';
import type { DocumentExportEntry } from '@/api/types';
import { json, mockApi, renderWithApp } from '@/test/render';
import ExportsPage from './ExportsPage';

afterEach(() => vi.unstubAllGlobals());

const HISTORY = 'GET /api/exports/document-history';
const ROUTES = {
  'GET /api/exports': [],
  'GET /api/exports/history': { items: [], total: 0 },
};
const DOCUMENT = 'b'.repeat(32);
const download = (
  title: string,
  format: DocumentExportEntry['format'] = 'txt',
  fileName = title + '.txt',
): DocumentExportEntry => ({
  id: title,
  documentId: DOCUMENT,
  title,
  format,
  fileName,
  createdAt: '2026-11-28T20:06:00Z',
});

function renderExports(search = '') {
  return renderWithApp(<ExportsPage />, { path: '/exports', route: '/exports' + search });
}

describe('Document downloads in Exports', () => {
  it('opens Documents from an empty audio view and offers directions for all document formats', async () => {
    mockApi({ ...ROUTES, [HISTORY]: [] });
    renderExports();
    const user = userEvent.setup();
    const tabs = within(screen.getByRole('navigation', { name: 'Export sections' }));
    expect(tabs.getByRole('link', { name: 'Audiobooks' })).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByRole('heading', { name: 'No audio exports yet' })).toBeVisible();
    await user.click(tabs.getByRole('link', { name: 'Documents' }));
    expect(tabs.getByRole('link', { name: 'Documents' })).toHaveAttribute('aria-current', 'page');
    const downloads = within(screen.getByRole('region', { name: 'Document downloads' }));
    expect(
      await downloads.findByRole('heading', { name: 'No document downloads yet' }),
    ).toBeVisible();
    expect(
      downloads.getByText(/download Word, plain text, Markdown, HTML, or the original/),
    ).toBeVisible();
    expect(downloads.getByText('PDF through print')).toBeVisible();
    expect(downloads.getByRole('link', { name: 'Go to your library' })).toHaveAttribute(
      'href',
      '/library',
    );
    expect(downloads.queryByRole('searchbox')).not.toBeInTheDocument();
  });

  it('shows each prepared format, finds new matches across all pages, and opens the source document', async () => {
    let entries = [
      download('Original', 'original', 'Original.epub'),
      download('Notes', 'markdown', 'Notes.md'),
      download('Web Edition', 'html', 'Web Edition.html'),
      ...Array.from({ length: 8 }, (_, index) => download(`Draft ${index + 1}`)),
      download('Café revised', 'docx', 'Edition-02.docx'),
    ];
    mockApi({ [HISTORY]: () => entries });
    const { queryClient, router } = renderExports('?view=documents');
    const user = userEvent.setup();
    const section = within(screen.getByRole('region', { name: 'Document downloads' }));
    const search = await section.findByRole('searchbox', { name: 'Search document downloads' });
    for (const format of ['Original file', 'Markdown (.md)', 'HTML (.html)']) {
      expect(section.getByText(format)).toBeVisible();
    }
    expect(section.getAllByText('Plain text (.txt)')).toHaveLength(7);
    const pages = within(section.getByRole('navigation', { name: 'Document download pages' }));
    expect(pages.getByRole('status')).toHaveTextContent('Page 1 of 2');
    await user.click(pages.getByRole('button', { name: 'Next page' }));
    expect(pages.getByRole('status')).toHaveTextContent('Page 2 of 2');
    expect(section.getByRole('article', { name: 'Café revised' })).toHaveTextContent(
      'Word (.docx)',
    );
    const saved = entries;
    entries = entries.slice(0, 2);
    await act(() => queryClient.invalidateQueries({ queryKey: exportKeys.documentHistory }));
    expect(await section.findByRole('article', { name: 'Original' })).toBeInTheDocument();
    entries = saved;
    await act(() => queryClient.invalidateQueries({ queryKey: exportKeys.documentHistory }));
    const restoredPages = await section.findByRole('navigation', {
      name: 'Document download pages',
    });
    expect(within(restoredPages).getByRole('status')).toHaveTextContent('Page 1 of 2');
    expect(section.queryByRole('article', { name: 'Draft 8' })).not.toBeInTheDocument();
    await user.type(search, 'missing');
    expect(section.getByRole('heading', { name: 'No matching downloads' })).toBeVisible();
    await user.clear(search);
    await user.type(search, 'CAFE\u0301 EDITION-02 WORD');
    const match = section.getByRole('article', { name: 'Café revised' });
    expect(match).toHaveTextContent('Edition-02.docx');
    expect(within(match).getByRole('time')).toHaveAttribute('datetime', '2026-11-28T20:06:00Z');
    expect(section.getAllByRole('article')).toHaveLength(1);
    await user.click(within(match).getByRole('link', { name: 'Open document' }));
    expect(router.state.location.pathname).toBe(`/read/${DOCUMENT}`);
  });

  it('allows retrying a failed document history without touching the audiobook queue', async () => {
    let ready = false;
    const { calls } = mockApi({
      [HISTORY]: () =>
        ready
          ? [download('Restored')]
          : json({ error: { code: 'io_error', message: 'History could not be loaded.' } }, 500),
    });
    renderExports('?view=documents');
    expect(screen.queryByRole('heading', { name: 'No document downloads yet' })).toBeNull();
    const error = within(await screen.findByRole('alert'));
    expect(error.getByText('History could not be loaded.')).toBeVisible();
    ready = true;
    await userEvent.setup().click(error.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('article', { name: 'Restored' })).toBeVisible();
    expect(calls.some(({ path }) => path === '/api/exports' || path === '/api/exports/queue')).toBe(
      false,
    );
  });
});
