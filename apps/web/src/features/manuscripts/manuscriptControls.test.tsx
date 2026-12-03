// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify that writing desk download, recovery and history controls preserve drafts.
 * Scope: Download options, stale browser recovery, and an unsuccessful restore.
 * Does NOT belong: Actual file creation or durable history storage.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { json, mockApi, renderWithApp } from '@/test/render';
import { keepRecovery, recoveryKey } from './draftRecovery';
import { draftOf, manuscriptKey, type Manuscript, type ManuscriptRevision } from './manuscriptData';
import { ManuscriptDownload } from './ManuscriptDownload';
import ManuscriptsPage from './ManuscriptsPage';

const CHAPTER = {
  id: 'b'.repeat(32),
  title: 'The quiet shore',
  text: 'The tide is carrying seaweed.',
};
const FIRST = {
  id: 'a'.repeat(32),
  title: 'Early morning',
  author: 'Mina Grey',
  chapters: [CHAPTER],
  updatedAt: '2026-11-01T12:00:00Z',
  createdAt: '2026-11-01T12:00:00Z',
  createdAtInferred: false,
  wordCount: 5,
  chapterCount: 1,
  revision: 1,
} satisfies Manuscript;
const BASE = '/api/manuscripts/' + FIRST.id;
const revisions = BASE + '/revisions';

function open(routes: Record<string, unknown>) {
  const api = mockApi(routes);
  const app = renderWithApp(<ManuscriptsPage />, {
    path: '/write/:manuscriptId?',
    route: '/write/' + FIRST.id,
  });
  return { ...app, ...api, user: userEvent.setup() };
}

afterEach(() => localStorage.clear());

it('passes the chosen layout options to Download only after confirmation', async () => {
  const onDownload = vi.fn();
  renderWithApp(<ManuscriptDownload disabled={false} loading={false} onDownload={onDownload} />);
  const user = userEvent.setup();
  const choose = async () => {
    await user.click(screen.getByRole('button', { name: /^Download$/ }));
    await user.click(screen.getByRole('button', { name: 'Web page (.html)' }));
    return within(screen.getByRole('dialog', { name: 'Download Web page (.html)' }));
  };

  const pending = await choose();
  await user.click(pending.getByRole('button', { name: 'Cancel' }));
  expect(onDownload).not.toHaveBeenCalled();
  const confirmed = await choose();
  for (const name of [
    'Include a title page',
    'Include the author’s name',
    'Include a table of contents',
    'Start chapters on a new page',
  ]) {
    await user.click(confirmed.getByRole('checkbox', { name }));
  }
  await user.click(confirmed.getByRole('button', { name: 'Download file' }));
  expect(onDownload).toHaveBeenCalledExactlyOnceWith({
    format: 'html',
    title_page: false,
    include_author: false,
    contents: true,
    chapter_breaks: false,
  });
});

it('compares removed chapters without attempting to restore them until confirmed', async () => {
  const laterChapter = { id: 'c'.repeat(32), title: 'At sea', text: 'The sails are full.' };
  const later = { ...FIRST, revision: 2, chapters: [laterChapter] };
  const summary = (item: Manuscript): ManuscriptRevision => ({
    ...item,
    savedAt: item.updatedAt,
    reason: 'saved',
  });
  let finishRestore!: () => void;
  const pending = new Promise<void>((resolve) => {
    finishRestore = resolve;
  });
  const { user, calls } = open({
    [`GET ${BASE}`]: later,
    [`GET ${revisions}`]: [summary(later), summary(FIRST)],
    [`GET ${revisions}/1`]: FIRST,
    [`POST ${revisions}/1/restore`]: async () => {
      await pending;
      return json(
        { error: { code: 'cannot_restore', message: 'Storage is temporarily unavailable.' } },
        503,
      );
    },
  });
  const history = () => within(screen.getByRole('dialog', { name: 'Version history' }));
  const confirm = () => within(screen.getByRole('dialog', { name: 'Restore version 1?' }));
  const openHistory = await screen.findByRole('button', { name: 'Version history' });
  const title = screen.getByLabelText('Manuscript title');
  await user.click(screen.getByRole('checkbox', { name: 'Autosave' }));
  fireEvent.change(title, { target: { value: 'Another unsaved draft' } });
  await user.click(openHistory);
  expect(
    await history().findByText('Save your current edits before restoring a version.'),
  ).toBeVisible();
  expect(history().getByRole('button', { name: 'Restore version 1' })).toBeDisabled();
  await user.keyboard('{Escape}');
  fireEvent.change(title, { target: { value: later.title } });
  await user.click(openHistory);
  expect(
    await history().findByRole('heading', { name: 'Version 1 · Chapter absent' }),
  ).toBeVisible();
  await user.selectOptions(history().getByLabelText('Compare chapter'), CHAPTER.id);
  expect(history().getByRole('heading', { name: 'Version 2 · Chapter absent' })).toBeVisible();
  await user.selectOptions(history().getByLabelText('Compare with'), '1');
  expect(
    await history().findAllByRole('heading', { name: 'Version 1 · The quiet shore' }),
  ).toHaveLength(2);
  await user.selectOptions(history().getByLabelText('Earlier version'), '2');
  expect(history().getByRole('button', { name: 'Restore version 2' })).toBeDisabled();
  await user.selectOptions(history().getByLabelText('Earlier version'), '1');
  await user.click(history().getByRole('button', { name: 'Restore version 1' }));
  await user.click(confirm().getByRole('button', { name: 'Cancel' }));
  expect(calls.some(({ method }) => method === 'POST')).toBe(false);
  await user.click(history().getByRole('button', { name: 'Restore version 1' }));
  await user.click(confirm().getByRole('button', { name: /^Restore version$/ }));
  await waitFor(() => expect(confirm().getByRole('button', { name: 'Cancel' })).toBeDisabled());
  await user.keyboard('{Escape}');
  expect(confirm().getByRole('button', { name: 'Cancel' })).toBeDisabled();
  await act(() => finishRestore());
  const reopened = within(await screen.findByRole('dialog', { name: 'Version history' }));
  expect(await reopened.findByRole('alert')).toHaveTextContent(
    'Storage is temporarily unavailable.',
  );
  expect(screen.getByLabelText('Chapter text')).toHaveTextContent(laterChapter.text);
});

it('keeps older recovered prose separate from a newer saved manuscript', async () => {
  const buffered = { ...draftOf(FIRST), chapters: [{ ...CHAPTER, text: 'My unsaved changes.' }] };
  const key = recoveryKey(FIRST.id);
  keepRecovery(key, buffered);
  const later = {
    ...FIRST,
    revision: 2,
    chapters: [{ ...CHAPTER, text: 'The newer saved revision.' }],
  };
  const { user, calls } = open({ [`GET ${BASE}`]: later });
  await user.click(await screen.findByRole('button', { name: 'Discard recovery copy' }));
  await user.click(
    within(screen.getByRole('dialog', { name: 'Discard this recovery copy?' })).getByRole(
      'button',
      { name: 'Cancel' },
    ),
  );
  expect(localStorage.getItem(key)).not.toBeNull();
  await user.click(screen.getByRole('button', { name: 'Recover edits' }));
  expect(screen.getByLabelText('Chapter text')).toHaveTextContent('My unsaved changes.');
  expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled();
  expect(await screen.findByText('This manuscript changed in another window')).toBeVisible();
  expect(calls.some(({ method }) => method === 'PUT')).toBe(false);
});

it('discards only the chosen recovery copy and warns if browser storage stops working', async () => {
  const key = recoveryKey(FIRST.id);
  keepRecovery(key, { ...draftOf(FIRST), title: 'Unsaved temporary title' });
  const { user } = open({ [`GET ${BASE}`]: FIRST });
  await user.click(await screen.findByRole('button', { name: 'Discard recovery copy' }));
  const discard = within(screen.getByRole('dialog', { name: 'Discard this recovery copy?' }));
  await user.click(discard.getByRole('button', { name: 'Discard recovery copy' }));
  expect(localStorage.getItem(key)).toBeNull();
  expect(screen.queryByText('Unsaved draft available')).not.toBeInTheDocument();
  const title = screen.getByLabelText('Manuscript title');
  expect(title).toHaveValue(FIRST.title);
  const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
  });
  try {
    fireEvent.change(title, { target: { value: 'A title worth keeping' } });
    expect(await screen.findByText(/Browser storage is unavailable for recovery/)).toBeVisible();
    expect(title).toHaveValue('A title worth keeping');
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled();
  } finally {
    blocked.mockRestore();
  }
});

it('keeps a newer revision observed while a pending save response arrives', async () => {
  let respond!: (response: Response) => void;
  const saving = new Promise<Response>((resolve) => {
    respond = resolve;
  });
  const { queryClient, user } = open({ [`GET ${BASE}`]: FIRST, [`PUT ${BASE}`]: () => saving });
  const title = await screen.findByLabelText('Manuscript title');
  fireEvent.change(title, { target: { value: 'The author’s new title' } });
  await user.click(screen.getByRole('button', { name: 'Save draft' }));
  expect(await screen.findByText('Saving draft…')).toBeVisible();
  const newest = { ...FIRST, revision: 3, title: 'Newest revision' };
  await act(() => queryClient.setQueryData(manuscriptKey(FIRST.id), newest));
  respond(json({ ...FIRST, revision: 2, title: 'The author’s new title' }));
  await waitFor(() => expect(title).toHaveValue(newest.title));
  expect(queryClient.getQueryData(manuscriptKey(FIRST.id))).toEqual(newest);
});
