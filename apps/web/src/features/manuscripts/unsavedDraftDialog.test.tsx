// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify that Save and leave keeps a manuscript draft safe when saving fails.
 * Scope: Edit a chapter, reject the first save, then persist the draft and navigate on retry.
 * Does NOT belong: Visual editor input or server-side persistence.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { desktop } from '@/lib/desktop';
import { json, mockApi, renderWithApp } from '@/test/render';
import type { Manuscript, ManuscriptWrite } from './manuscriptData';
import ManuscriptsPage from './ManuscriptsPage';
import { UnsavedDraftDialog } from './UnsavedDraftDialog';

it('reports dirty drafts and in-flight saves to the desktop and clears the flag on unmount', async () => {
  vi.stubGlobal('__TTSNATIVE_DESKTOP__', true);
  const sync = vi.spyOn(desktop, 'setDraftDirty').mockResolvedValue(undefined);
  try {
    const props = {
      dirty: false,
      saving: false,
      saveAndLeave: vi.fn(),
      error: null,
      conflict: false,
    };
    const view = renderWithApp(<UnsavedDraftDialog {...props} />);
    expect(sync).toHaveBeenLastCalledWith(false);
    view.unmount();

    const dirty = renderWithApp(<UnsavedDraftDialog {...props} dirty />);
    expect(sync).toHaveBeenLastCalledWith(true);
    dirty.unmount();
    expect(sync).toHaveBeenLastCalledWith(false);

    sync.mockRejectedValueOnce(new Error('Native window stopped accepting commands'));
    const saving = renderWithApp(<UnsavedDraftDialog {...props} saving />);
    expect(sync).toHaveBeenLastCalledWith(true);
    sync.mockRejectedValueOnce(new Error('Native window already closed'));
    saving.unmount();
    expect(sync).toHaveBeenLastCalledWith(false);
  } finally {
    sync.mockRestore();
    vi.unstubAllGlobals();
  }
});

it.each([
  { code: 'refused', status: 503, report: true },
  { code: 'manuscript_changed', status: 409, report: false },
])('keeps a draft when Save and leave returns $code, then saves on retry', async (failure) => {
  const chapter = { id: 'd'.repeat(32), title: 'The visit', text: 'The train was late.' };
  const draft = { title: 'The Station', author: '', revision: 1, chapters: [chapter] };
  const saved: Manuscript = {
    ...draft,
    id: 'e'.repeat(32),
    updatedAt: '2026-12-02T00:00:00Z',
    createdAt: '2026-12-02T00:00:00Z',
    createdAtInferred: false,
    wordCount: 4,
    chapterCount: 1,
  };
  const route = `/write/${saved.id}`;
  const path = `/api/manuscripts/${saved.id}`;
  const addition = ' I waited on the platform.';
  const updatedText = chapter.text + addition;
  let failFirstSave!: (response: Response) => void;
  const firstSave = new Promise<Response>((resolve) => {
    failFirstSave = resolve;
  });
  let retry = false;
  const { calls } = mockApi({
    [`GET ${path}`]: saved,
    'GET /api/manuscripts': [],
    [`PUT ${path}`]: (_: URL, request: RequestInit) => {
      const change = JSON.parse(String(request.body)) as ManuscriptWrite;
      return retry ? { ...saved, ...change, revision: change.revision + 1 } : firstSave;
    },
  });
  const { router } = renderWithApp(<ManuscriptsPage />, { path: '/write/:manuscriptId?', route });
  const user = userEvent.setup();
  await screen.findByLabelText('Chapter text');
  await user.click(screen.getByRole('checkbox', { name: 'Autosave' }));
  await user.click(screen.getByRole('button', { name: 'Markdown source' }));
  const field = screen.getByLabelText('Chapter text');
  await user.type(field, addition);

  const back = screen.getByRole('link', { name: 'All manuscripts' });
  const dialogName = 'Leave with unsaved changes?';
  await user.click(back);
  expect(screen.getByRole('dialog', { name: dialogName })).toBeInTheDocument();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await user.click(back);
  const dialog = within(screen.getByRole('dialog', { name: dialogName }));
  const saveAndLeave = dialog.getByRole('button', { name: 'Save and leave' });
  await user.click(saveAndLeave);
  await waitFor(() => expect(saveAndLeave).toHaveAttribute('aria-busy', 'true'));
  await user.keyboard('{Escape}');
  expect(saveAndLeave).toBeInTheDocument();
  failFirstSave(
    json({ error: { code: failure.code, message: 'Could not save the draft.' } }, failure.status),
  );
  expect(await dialog.findByRole('alert')).toHaveTextContent('Could not save the draft.');
  expect(Boolean(dialog.queryByRole('link', { name: 'Report on GitHub' }))).toBe(failure.report);
  expect(field).toHaveValue(updatedText);
  expect(router.state.location.pathname).toBe(route);

  retry = true;
  await user.click(saveAndLeave);
  expect(await screen.findByText('No manuscripts yet')).toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/write');
  const writes = calls.filter((call) => call.method === 'PUT' && call.path === path);
  const expected = { ...draft, chapters: [{ ...chapter, text: updatedText }] };
  expect(writes.map(({ body }) => JSON.parse(String(body)))).toEqual([expected, expected]);
});
