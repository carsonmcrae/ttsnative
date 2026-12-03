// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify Included books Settings on the host and paired devices.
 * Scope: Availability, reported storage, confirmation, network failures, and read-only remote UI.
 * Does NOT belong: Download implementation or opening books from Explore.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { IncludedBooksStatus } from '@/api/types';
import * as lan from '@/features/lan/LanIndicator';
import { json, mockApi, renderWithApp } from '@/test/render';
import { IncludedBooksSection } from './IncludedBooksSection';

const route = '/api/library/works/settings';
const downloads = '/api/library/works/downloads';
const installed = {
  enabled: true,
  bundled: false,
  bundledCount: 1,
  bundledBytes: 8192,
  downloadedCount: 2,
  downloadedBytes: 1024,
  libraryCount: 3,
  libraryBytes: 2048,
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function setup(initial: IncludedBooksStatus, extra: Record<string, unknown> = {}) {
  let books = initial;
  const api = mockApi({
    [`GET ${route}`]: () => books,
    [`PUT ${route}`]: (_: URL, init: RequestInit) => {
      const { enabled } = JSON.parse(String(init.body)) as { enabled: boolean };
      books = { ...books, enabled };
      return books;
    },
    [`DELETE ${downloads}`]: () => {
      books = { ...books, downloadedCount: 0, downloadedBytes: 0 };
      return books;
    },
    ...extra,
  });
  renderWithApp(<IncludedBooksSection />);
  return { ...api, user: userEvent.setup() };
}

it('hides the collection and only removes its downloaded originals after confirmation', async () => {
  const { user, calls } = setup(installed);
  const control = await screen.findByRole('switch', { name: 'Show included books' });
  expect(control).toBeChecked();
  expect(screen.getByText('2 cached downloads · 1.0 KB in removable EPUB files')).toBeVisible();
  expect(
    screen.getByText('3 books in your library · 2.0 KB in retained EPUB originals'),
  ).toBeVisible();
  expect(screen.getByText('1 EPUB included with this installation · 8.0 KB')).toBeVisible();
  expect(screen.getByRole('link', { name: 'My library' })).toHaveAttribute('href', '/library');
  await user.click(control);
  expect(await screen.findByText(/Books you opened are still in your library/)).toBeInTheDocument();
  const remove = screen.getByRole('button', { name: 'Remove book downloads' });
  await user.click(remove);
  const dialog = screen.getByRole('dialog', { name: 'Remove included book downloads?' });
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(calls.some(({ method }) => method === 'DELETE')).toBe(false);
  await user.click(remove);
  await user.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove downloads' }),
  );
  expect(
    await screen.findByText('0 cached downloads · 0 B in removable EPUB files'),
  ).toBeInTheDocument();
  expect(
    screen.getByText('3 books in your library · 2.0 KB in retained EPUB originals'),
  ).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(
    calls.filter(({ method }) => method !== 'GET').map(({ method, path }) => [method, path]),
  ).toEqual([
    ['PUT', route],
    ['DELETE', downloads],
  ]);
});

it('shows the bundled availability and leaves changes to the host when paired', async () => {
  vi.spyOn(lan, 'onThisComputer').mockReturnValue(false);
  setup({ ...installed, bundled: true });
  expect(await screen.findByText(/They are available offline/)).toBeInTheDocument();
  expect(screen.getByText(/Manage included books on the computer/)).toBeInTheDocument();
  expect(
    screen.getByText('3 books in your library · 2.0 KB in retained EPUB originals'),
  ).toBeVisible();
  expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Remove book downloads' })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'My library' })).not.toBeInTheDocument();
});

it('allows a retry after loading fails and reports a refused setting change', async () => {
  let reads = 0;
  const empty = {
    ...installed,
    bundledCount: 0,
    bundledBytes: 0,
    downloadedCount: 0,
    downloadedBytes: 0,
    libraryCount: 0,
    libraryBytes: 0,
  };
  const refused = () =>
    json({ error: { code: 'refused', message: 'Unable to save included books.' } }, 409);
  const { user } = setup(empty, {
    [`GET ${route}`]: () => (++reads === 1 ? refused() : empty),
    [`PUT ${route}`]: refused,
  });
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to save included books.');
  await user.click(screen.getByRole('button', { name: 'Retry' }));
  await user.click(await screen.findByRole('switch', { name: 'Show included books' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to save included books.');
  await waitFor(() =>
    expect(screen.getByRole('switch', { name: 'Show included books' })).toBeChecked(),
  );
});
