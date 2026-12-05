// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify writing desk actions against saved manuscript revisions.
 * Scope: Create, edit, organize, restore, read or download, navigation, and request failures.
 * Does NOT belong: Actual document rendering, persistence or LAN authorization in the server.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import * as lan from '@/features/lan/LanIndicator';
import { documentDetail, json, mockApi, renderWithApp } from '@/test/render';
import ManuscriptsPage from './ManuscriptsPage';
import {
  downloadManuscript,
  manuscriptKey,
  type Manuscript,
  type ManuscriptWrite,
} from './manuscriptData';

const BASE = '/api/manuscripts';
const INITIAL: Manuscript = {
  id: 'a'.repeat(32),
  title: 'The Tin Roof',
  author: 'Mina West',
  chapters: [{ id: 'b'.repeat(32), title: 'Morning', text: 'Rain taps the tin roof.' }],
  updatedAt: '2026-12-02T00:00:00Z',
  createdAt: '2026-12-01T00:00:00Z',
  createdAtInferred: false,
  wordCount: 5,
  chapterCount: 1,
  revision: 1,
};
const PATH = BASE + '/' + INITIAL.id;
const ROUTE = '/write/' + INITIAL.id;

beforeAll(async () => {
  await import('./ManuscriptEditor');
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

function open(routes: Record<string, unknown>, route = ROUTE) {
  const api = mockApi(routes);
  const view = renderWithApp(<ManuscriptsPage />, { path: '/write/:manuscriptId?', route });
  return { ...api, ...view, user: userEvent.setup() };
}

const chapterText = () => screen.getByLabelText('Chapter text');
const chapterTitle = () => screen.getByLabelText('Chapter title');
const save = () => screen.getByRole('button', { name: 'Save draft' });
const editSource = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: 'Markdown source' }));
  return chapterText();
};
const downloadButton = () => screen.getByRole('button', { name: 'Download' });
const refused = (message: string, status = 503, code = 'refused') =>
  json({ error: { code, message } }, status);

function holdResponse() {
  let send!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    send = resolve;
  });
  return { pending, send };
}

function savedDraft() {
  const state = { item: INITIAL };
  const routes = {
    [`GET ${PATH}`]: () => state.item,
    [`PUT ${PATH}`]: (_: URL, request: RequestInit) => {
      const change = JSON.parse(String(request.body)) as ManuscriptWrite;
      state.item = { ...state.item, ...change, revision: change.revision + 1 };
      return state.item;
    },
  };
  return { state, routes };
}

it('creates a manuscript from the empty shelf and validates its title', async () => {
  let rejected = true;
  const creation = holdResponse();
  const { user, router, calls } = open(
    {
      [`GET ${BASE}`]: [],
      [`GET ${PATH}`]: INITIAL,
      [`POST ${BASE}`]: () => (rejected ? refused('Try again shortly.') : creation.pending),
    },
    '/write',
  );
  expect(await screen.findByText('No manuscripts yet')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'New manuscript' }));
  let dialog = within(screen.getByRole('dialog', { name: 'New manuscript' }));
  await user.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'New manuscript' }));
  dialog = within(screen.getByRole('dialog', { name: 'New manuscript' }));
  const title = dialog.getByLabelText('Title');
  const create = dialog.getByRole('button', { name: 'Create manuscript' });
  await user.type(title, '   ');
  expect(create).toBeDisabled();
  fireEvent.submit(create.closest('form')!);
  expect(calls.some(({ method }) => method === 'POST')).toBe(false);
  await user.clear(title);
  await user.type(title, INITIAL.title);
  await user.click(create);
  expect(await dialog.findByRole('alert')).toHaveTextContent('Try again shortly.');
  rejected = false;
  await user.click(create);
  await waitFor(() => expect(create).toHaveAttribute('aria-busy', 'true'));
  fireEvent.submit(create.closest('form')!);
  await user.keyboard('{Escape}');
  expect(dialog.getByLabelText('Title')).toBeInTheDocument();
  creation.send(json(INITIAL, 201));
  await waitFor(() => expect(router.state.location.pathname).toBe(ROUTE));
  expect(await screen.findByRole('heading', { name: INITIAL.title })).toBeInTheDocument();
  expect(
    calls
      .filter(({ method, path }) => method === 'POST' && path === '/api/manuscripts')
      .map(({ body }) => JSON.parse(String(body))),
  ).toEqual([{ title: INITIAL.title }, { title: INITIAL.title }]);
});

it('retries a failed shelf and draft load, then opens the chosen draft', async () => {
  let shelfAvailable = false;
  let draftAvailable = false;
  const { user } = open(
    {
      [`GET ${BASE}`]: () =>
        shelfAvailable
          ? [
              { ...INITIAL, chapterCount: 1 },
              {
                ...INITIAL,
                id: 'd'.repeat(32),
                title: 'Second',
                author: '',
                chapterCount: 2,
                wordCount: 1,
                updatedAt: '',
              },
            ]
          : refused('Shelf temporarily unavailable.'),
      [`GET ${PATH}`]: () => (draftAvailable ? INITIAL : refused('Draft temporarily unavailable.')),
    },
    '/write',
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('Shelf temporarily unavailable.');
  shelfAvailable = true;
  await user.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('link', { name: /Second.*2 chapters.*1 word/ })).toHaveTextContent(
    'Date unavailable',
  );
  await user.click(await screen.findByRole('link', { name: /The Tin Roof.*Mina West.*1 chapter/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Draft temporarily unavailable.');
  const report = screen.getByRole<HTMLAnchorElement>('link', { name: 'Report on GitHub' });
  expect(new URL(report.href).searchParams.get('diagnostics')).toContain('http_503');
  draftAvailable = true;
  await user.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByLabelText('Chapter text')).toHaveTextContent(INITIAL.chapters[0]!.text);
});

it('validates the editor and saves edited chapter text, metadata and chapter order', async () => {
  const { state, routes } = savedDraft();
  const { user, calls } = open(routes);
  const title = await screen.findByLabelText('Manuscript title');
  await user.click(screen.getByRole('checkbox', { name: 'Autosave' }));
  const nav = within(screen.getByRole('navigation', { name: 'Chapters' }));
  expect(save()).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Remove chapter' })).toBeDisabled();
  await user.clear(title);
  expect(screen.getByText('Enter a manuscript title.')).toBeInTheDocument();
  expect(save()).toBeDisabled();
  await user.type(title, 'At the Waterline');
  await user.clear(screen.getByLabelText('Author (optional)'));
  await user.type(screen.getByLabelText('Author (optional)'), 'An Author');
  await user.click(nav.getByRole('button', { name: 'Add chapter' }));
  await user.clear(chapterTitle());
  expect(screen.getByText('Enter a chapter title.')).toBeInTheDocument();
  expect(save()).toBeDisabled();
  await user.type(chapterTitle(), 'Dusk');
  await user.type(await editSource(user), 'Evening rain.');
  await user.click(screen.getByRole('button', { name: 'Move chapter up' }));
  expect(
    nav
      .getAllByRole('button')
      .slice(1)
      .map((row) => row.textContent),
  ).toEqual(['1Dusk', '2Morning']);
  await user.click(screen.getByRole('button', { name: 'Move chapter down' }));
  await user.click(screen.getByRole('button', { name: 'Move chapter up' }));
  expect(downloadButton()).toBeDisabled();
  await user.click(save());
  expect(await screen.findByText('Draft saved.')).toBeInTheDocument();
  expect(state.item.chapters.map(({ title, text }) => [title, text])).toEqual([
    ['Dusk', 'Evening rain.'],
    ['Morning', 'Rain taps the tin roof.'],
  ]);
  expect(state.item).toMatchObject({ title: 'At the Waterline', author: 'An Author', revision: 2 });

  await user.click(nav.getByRole('button', { name: /Morning/ }));
  expect(await editSource(user)).toHaveValue('Rain taps the tin roof.');
  await user.click(screen.getByRole('button', { name: 'Remove chapter' }));
  let discard = within(screen.getByRole('dialog', { name: 'Remove this chapter?' }));
  await user.click(discard.getByRole('button', { name: 'Cancel' }));
  expect(nav.getByRole('button', { name: /Morning/ })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Remove chapter' }));
  discard = within(screen.getByRole('dialog', { name: 'Remove this chapter?' }));
  await user.click(discard.getByRole('button', { name: 'Remove chapter' }));
  expect(chapterTitle()).toHaveValue('Dusk');
  await user.click(save());
  await waitFor(() => expect(state.item.revision).toBe(3));
  const attempts = calls.filter(({ method, path }) => method === 'PUT' && path === PATH);
  expect(attempts.map(({ body }) => JSON.parse(String(body)).revision)).toEqual([1, 2]);
  expect(state.item.chapters.map(({ title }) => title)).toEqual(['Dusk']);
});

it('warns before reload or in-app navigation when a draft has local edits', async () => {
  const { user, router } = open({ [`GET ${PATH}`]: INITIAL, [`GET ${BASE}`]: [] });
  await screen.findByLabelText('Chapter text');
  await editSource(user);
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  await user.type(chapterText(), ' Keep my changes.');
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
  const back = screen.getByRole('link', { name: 'All manuscripts' });
  await user.click(back);
  let dialog = within(screen.getByRole('dialog', { name: 'Leave with unsaved changes?' }));
  await user.click(dialog.getByRole('button', { name: 'Keep editing' }));
  expect(router.state.location.pathname).toBe(ROUTE);
  expect(chapterText()).toHaveValue('Rain taps the tin roof. Keep my changes.');
  await user.click(back);
  dialog = within(screen.getByRole('dialog', { name: 'Leave with unsaved changes?' }));
  await user.click(dialog.getByRole('button', { name: 'Leave without saving' }));
  expect(await screen.findByText('No manuscripts yet')).toBeInTheDocument();
});

it('does not query manuscripts on a paired phone', async () => {
  vi.spyOn(lan, 'onThisComputer').mockReturnValue(false);
  const { calls } = open({});
  expect(await screen.findByText('Open the writing desk on your computer')).toBeInTheDocument();
  expect(calls.some(({ path }) => path.startsWith(BASE))).toBe(false);
});

it('keeps local edits on save failure and conflict, and only reloads when confirmed', async () => {
  let accepted = false;
  let conflicted = false;
  let reload = false;
  let reloadError = true;
  const remote = {
    ...INITIAL,
    revision: 2,
    chapters: [{ id: 'c'.repeat(32), title: 'Dawn', text: 'A newer revision.' }],
  };
  const { user } = open({
    [`GET ${PATH}`]: () => {
      if (!reload) return INITIAL;
      return reloadError ? refused('Cannot reload right now.') : remote;
    },
    [`PUT ${PATH}`]: (_: URL, request: RequestInit) => {
      if (accepted) {
        const change = JSON.parse(String(request.body)) as ManuscriptWrite;
        expect(change.revision).toBe(2);
        return { ...remote, ...change, revision: 3 };
      }
      return conflicted
        ? refused('Changed elsewhere.', 409, 'manuscript_changed')
        : refused('Check the connection and try again.');
    },
  });
  await screen.findByLabelText('Chapter text');
  await user.click(screen.getByRole('checkbox', { name: 'Autosave' }));
  await editSource(user);
  await user.type(chapterText(), ' This is unsaved work.');
  await user.click(save());
  expect(await screen.findByRole('alert')).toHaveTextContent('Check the connection and try again.');
  expect(chapterText()).toHaveValue('Rain taps the tin roof. This is unsaved work.');

  conflicted = true;
  await user.click(save());
  expect(await screen.findByText('This manuscript changed in another window')).toBeInTheDocument();
  expect(save()).toBeDisabled();
  const copy = screen.getByRole('button', { name: 'Copy unsaved draft' });
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('Denied'));
  await user.click(copy);
  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t copy the draft.');
  await user.click(copy);
  expect(await screen.findByText('Draft copied.')).toBeInTheDocument();
  expect(await navigator.clipboard.readText()).toContain('This is unsaved work.');

  const latest = screen.getByRole('button', { name: 'Reload saved draft' });
  await user.click(latest);
  const dialog = () => within(screen.getByRole('dialog', { name: 'Replace the unsaved edits?' }));
  await user.click(dialog().getByRole('button', { name: 'Cancel' }));
  expect(chapterText()).toHaveValue('Rain taps the tin roof. This is unsaved work.');

  reload = true;
  await user.click(latest);
  await user.click(dialog().getByRole('button', { name: 'Reload and discard edits' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reload right now.');
  expect(chapterText()).toHaveValue('Rain taps the tin roof. This is unsaved work.');
  reloadError = false;
  await user.click(latest);
  await user.click(dialog().getByRole('button', { name: 'Reload and discard edits' }));
  await waitFor(() => expect(chapterText()).toHaveTextContent('A newer revision.'));
  expect(chapterTitle()).toHaveValue('Dawn');
  expect(screen.queryByText('This manuscript changed in another window')).not.toBeInTheDocument();
  accepted = true;
  await user.type(await editSource(user), ' Continue from here.');
  await user.click(save());
  expect(await screen.findByText('Draft saved.')).toBeInTheDocument();
});

it('downloads both formats and opens a saved reading copy after retry', async () => {
  const readResult = documentDetail();
  const download = vi.fn();
  const revoke = vi.fn();
  vi.stubGlobal(
    'URL',
    class extends URL {
      static override createObjectURL = vi.fn(() => 'blob:manuscript');
      static override revokeObjectURL = revoke;
    },
  );
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    download(this.download);
  });
  const word = holdResponse();
  const markdown = holdResponse();
  let opening = false;
  const { user, router, calls } = open({
    [`GET ${PATH}`]: INITIAL,
    [`GET ${PATH}/export`]: (url: URL) =>
      url.searchParams.get('format') === 'docx' ? word.pending : markdown.pending,
    [`POST ${PATH}/read`]: () => (opening ? readResult : refused('Cannot build a reading copy.')),
  });
  await screen.findByLabelText('Chapter text');
  async function chooseFormat(name: string) {
    await user.click(downloadButton());
    await user.click(screen.getByRole('button', { name }));
    await user.click(screen.getByRole('button', { name: 'Download file' }));
  }
  await chooseFormat('Word (.docx)');
  await waitFor(() => expect(downloadButton()).toHaveAttribute('aria-busy', 'true'));
  word.send(new Response('export'));
  await waitFor(() => expect(download).toHaveBeenCalledWith('The Tin Roof.docx'));
  await chooseFormat('Markdown (.md)');
  await waitFor(() => expect(downloadButton()).toHaveAttribute('aria-busy', 'true'));
  markdown.send(new Response('export'));
  await waitFor(() => expect(download).toHaveBeenCalledWith('The Tin Roof.md'));
  const formats = calls.filter(({ path }) => path.endsWith('/export'));
  expect(formats.map(({ query }) => query.get('format'))).toEqual(['docx', 'md']);
  downloadManuscript(new Blob(['# Title']), '♥', 'md');
  expect(download).toHaveBeenCalledWith('Manuscript.md');

  const read = screen.getByRole('button', { name: 'Open reading copy' });
  await user.click(read);
  expect(await screen.findByRole('alert')).toHaveTextContent('Cannot build a reading copy.');
  opening = true;
  await user.click(read);
  await waitFor(() => expect(router.state.location.pathname).toBe('/read/' + readResult.id));
  await waitFor(() => expect(revoke).toHaveBeenCalledTimes(3), { timeout: 1900 });
});

it('keeps the reading action unavailable for an empty manuscript', async () => {
  const empty = { ...INITIAL, chapters: [{ ...INITIAL.chapters[0]!, text: '' }] };
  open({ [`GET ${PATH}`]: empty });
  await screen.findByLabelText('Chapter text');
  expect(screen.getByRole('button', { name: 'Open reading copy' })).toBeDisabled();
});

it('restores an explicitly chosen historical version while retaining saved metadata', async () => {
  const earlier = { ...INITIAL, title: 'First draft', createdAtInferred: true };
  const current = {
    ...earlier,
    revision: 2,
    title: 'Current title',
    chapters: [{ ...earlier.chapters[0]!, text: 'The tide has turned.' }],
  };
  const revision = (item: Manuscript) => ({
    revision: item.revision,
    savedAt: item.updatedAt,
    title: item.title,
    author: item.author,
    chapterCount: item.chapters.length,
    wordCount: item.wordCount,
    reason: 'saved',
  });
  const { user, calls } = open({
    [`GET ${PATH}`]: current,
    [`GET ${PATH}/revisions`]: [revision(current), revision(earlier)],
    [`GET ${PATH}/revisions/1`]: earlier,
    [`POST ${PATH}/revisions/1/restore`]: { ...earlier, revision: 3 },
  });
  expect(await screen.findByText('First known save')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Version history' }));
  const history = within(screen.getByRole('dialog', { name: 'Version history' }));
  expect(await history.findByText('Version 1 · Morning')).toBeVisible();
  expect(history.getByText('Version 1 · Morning').parentElement).toHaveTextContent(
    'Rain taps the tin roof.',
  );
  expect(history.getByText('Version 2 · Morning').parentElement).toHaveTextContent(
    'The tide has turned.',
  );
  expect(history.getByLabelText('Compare with')).toHaveValue('2');
  await user.click(history.getByRole('button', { name: 'Restore version 1' }));
  const confirm = within(screen.getByRole('dialog', { name: 'Restore version 1?' }));
  expect(calls.some(({ method }) => method === 'POST')).toBe(false);
  await user.click(confirm.getByRole('button', { name: 'Restore version' }));
  expect(await screen.findByRole('heading', { name: 'First draft' })).toBeVisible();
  expect(calls.find(({ method }) => method === 'POST')?.body).toBe('{"expectedRevision":2}');
});

it('recovers a browser draft after reload interrupts a save and commits it through autosave', async () => {
  const { state, routes } = savedDraft();
  const interrupted = holdResponse();
  const previous = open({ ...routes, [`PUT ${PATH}`]: () => interrupted.pending });
  await screen.findByLabelText('Chapter text');
  await previous.user.click(screen.getByRole('checkbox', { name: 'Autosave' }));
  fireEvent.change(await editSource(previous.user), { target: { value: 'The window rattled.' } });
  await previous.user.click(save());
  expect(await screen.findByText('Saving draft…')).toBeVisible();
  previous.unmount();
  interrupted.send(json({ error: { code: 'offline', message: 'Connection closed.' } }, 503));

  const restarted = open(routes);
  expect(await screen.findByText('Unsaved draft available')).toBeVisible();
  expect(chapterText()).toHaveTextContent(INITIAL.chapters[0]!.text);
  await restarted.user.click(screen.getByRole('button', { name: 'Recover edits' }));
  expect(chapterText()).toHaveTextContent('The window rattled.');
  expect(screen.getByText(/autosave pending/)).toBeVisible();
  await waitFor(() => expect(state.item.revision).toBe(2), { timeout: 5000 });
  expect(state.item.chapters[0]?.text).toBe('The window rattled.');
  expect(localStorage.length).toBe(0);
});

it('keeps typing during a save and sends the next write against the accepted revision', async () => {
  const first = holdResponse();
  const captured: ManuscriptWrite[] = [];
  const { user } = open({
    [`GET ${PATH}`]: INITIAL,
    [`PUT ${PATH}`]: (_: URL, init: RequestInit) => {
      const sent = JSON.parse(String(init.body)) as ManuscriptWrite;
      captured.push(sent);
      return captured.length === 1 ? first.pending : { ...INITIAL, ...sent, revision: 3 };
    },
  });
  await screen.findByLabelText('Chapter text');
  await user.click(screen.getByRole('checkbox', { name: 'Autosave' }));
  const field = await editSource(user);
  fireEvent.change(field, { target: { value: 'The waves grew higher.' } });
  await user.click(save());
  expect(await screen.findByText('Saving draft…')).toBeVisible();
  expect(field).toBeEnabled();
  fireEvent.change(field, { target: { value: 'The waves grew higher. We turned back.' } });
  first.send(json({ ...INITIAL, ...captured[0], revision: 2 }));
  await waitFor(() => expect(save()).toBeEnabled());
  expect(field).toHaveValue('The waves grew higher. We turned back.');
  await user.click(save());
  expect(await screen.findByText('Draft saved.')).toBeVisible();
  expect(captured.map(({ revision }) => revision)).toEqual([1, 2]);
  expect(captured[1]?.chapters[0]?.text).toBe('The waves grew higher. We turned back.');
});

it('shows an externally saved revision when clean and keeps local edits when dirty', async () => {
  const { user, queryClient } = open({ [`GET ${PATH}`]: INITIAL });
  await screen.findByLabelText('Chapter text');
  const remote = { ...INITIAL, title: 'A revised name', revision: 2 };
  await act(() => {
    queryClient.setQueryData(manuscriptKey(INITIAL.id), remote);
  });
  expect(await screen.findByRole('heading', { name: remote.title })).toBeVisible();
  const field = await editSource(user);
  fireEvent.change(field, { target: { value: 'Unsaved work in this window.' } });
  await act(() => {
    queryClient.setQueryData(manuscriptKey(INITIAL.id), { ...remote, revision: 3 });
  });
  expect(await screen.findByText('This manuscript changed in another window')).toBeVisible();
  expect(field).toHaveValue('Unsaved work in this window.');
  expect(save()).toBeDisabled();
});
