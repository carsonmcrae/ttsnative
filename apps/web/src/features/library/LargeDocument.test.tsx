// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the decision to add or skip a large book.
 * Scope: Local review, file identity, section selection, queue behavior and phone guidance.
 * Does NOT belong: Document parsing or server-side policy.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import * as lan from '@/features/lan/LanIndicator';
import { documentDetail, json, kokoro, mockApi, preferences, renderWithApp } from '@/test/render';
import LibraryPage from './LibraryPage';

const pdf = () => new File(['%PDF-1.4'], 'notes.pdf', { type: 'application/pdf' });
const notice = {
  digest: 'e'.repeat(64),
  threshold: 2000000,
  characters: 4062470,
  chapters: ['Introduction', 'Observation', 'Results'],
};

async function largeUpload(files: File[], response: (url: URL) => unknown) {
  const { calls } = mockApi({
    'GET /api/engines': [kokoro()],
    'GET /api/preferences': preferences,
    'GET /api/voices': [],
    'GET /api/documents': [],
    'POST /api/documents/upload': response,
  });
  const view = { user: userEvent.setup(), ...renderWithApp(<LibraryPage />) };
  const [input] = await screen.findAllByTestId('file-input');
  await view.user.upload(input as HTMLInputElement, files);
  return { ...view, uploads: () => calls.filter(({ path }) => path === '/api/documents/upload') };
}

it('confirms only selected EPUB sections against the same file in book order', async () => {
  const book = new File(['book'], 'Physics.epub');
  const { user, uploads, router } = await largeUpload([book], (url) =>
    url.searchParams.get('largeText') === 'review' ? notice : documentDetail(),
  );
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByText(/4,062,470/)).toHaveTextContent(book.name);
  expect(uploads()).toHaveLength(1);
  await user.click(dialog.getByText('Choose chapters'));
  const add = dialog.getByText('Add selection').closest('button')!;
  expect(add).toBeDisabled();
  await user.click(dialog.getByLabelText('2. Observation'));
  await user.click(dialog.getByLabelText('2. Observation'));
  expect(add).toBeDisabled();
  await user.click(dialog.getByLabelText('3. Results'));
  await user.click(dialog.getByLabelText('1. Introduction'));
  expect(dialog.getByRole('status')).toHaveTextContent('2 of 3');
  await user.click(add);
  await waitFor(() => expect(router.state.location.pathname).toBe(`/read/${documentDetail().id}`));
  expect(uploads()[1]?.query.get('epubSections')).toBe('101');
  expect(uploads()[1]?.query.get('largeText')).toBe(notice.digest);
  expect(uploads()[1]?.body).toBe(book);
});

it('allows switching back to the whole book and skipping a different file in a batch', async () => {
  const { user, uploads } = await largeUpload([pdf(), new File(['x'], 'Book.epub')], (url) => {
    if (url.searchParams.get('filename') === 'notes.pdf')
      return { ...notice, characters: null, chapters: [] };
    return url.searchParams.get('largeText') === 'review' ? notice : documentDetail();
  });
  expect(await screen.findByText(/more than 2,000,000/)).toBeVisible();
  expect(screen.queryByText('Choose chapters')).toBeNull();
  await user.keyboard('{Escape}');
  await user.click(await screen.findByText('Choose chapters'));
  await user.click(screen.getByText('Use whole book'));
  await user.click(screen.getByText('Add whole document'));
  expect(await screen.findByText('Added 1 of 2 documents')).toBeVisible();
  expect(screen.getByText('Skipped 1 from this selection.')).toBeVisible();
  expect(uploads()).toHaveLength(3);
  expect(uploads()[2]?.query.has('epubSections')).toBe(false);
});

it('skips a single document without filing an error', async () => {
  const { user, uploads } = await largeUpload([pdf()], () => notice);
  await user.click(await screen.findByText('Skip file'));
  await waitFor(() => expect(screen.queryByText(/Reading notes.pdf/)).toBeNull());
  expect(screen.queryByRole('alert')).toBeNull();
  expect(uploads()).toHaveLength(1);
});

it('drops an outstanding review if the library closes', async () => {
  const { unmount, uploads } = await largeUpload([pdf()], () => notice);
  await screen.findByText('Skip file');
  unmount();
  expect(uploads()).toHaveLength(1);
});

it('does not reopen a late review after leaving', async () => {
  let finish!: () => void;
  const { unmount, uploads } = await largeUpload(
    [pdf()],
    () =>
      new Promise((resolve) => {
        finish = () => resolve(notice);
      }),
  );
  await waitFor(() => expect(uploads()).toHaveLength(1));
  unmount();
  await act(async () => finish());
  expect(uploads()).toHaveLength(1);
});

it('directs a phone to the host without requesting a local exception', async () => {
  const host = vi.spyOn(lan, 'onThisComputer').mockReturnValue(false);
  const { uploads } = await largeUpload([pdf()], () =>
    json({ error: { code: 'text_limit', message: 'Too long' } }, 422),
  );
  expect(await screen.findByText(/Add this large file on the computer/)).toBeVisible();
  expect(uploads()[0]?.query.has('largeText')).toBe(false);
  host.mockRestore();
});
