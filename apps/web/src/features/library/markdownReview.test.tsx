// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify that the ordinary Library upload can review and edit a Markdown draft.
 * Scope: Picker and drop paths, preview and commit, cancel, failed drafts and direct import.
 * Does NOT belong: Markdown parsing or Reader playback.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { documentDetail, json, mockApi, preferences, renderWithApp } from '@/test/render';
import LibraryPage from './LibraryPage';

const REVIEW = '/api/documents/markdown-preview';
const UPLOAD = '/api/documents/upload';
const SOURCE = '# Original heading\n\nFirst line\nSecond line  \nThird line.\n\nLast paragraph.';
const READING = {
  title: 'Original heading',
  blocks: [
    { kind: 'heading', text: 'Original heading' },
    { kind: 'paragraph', text: 'First line\nSecond line\nThird line.' },
  ],
  truncated: false,
};
const DRAFT = { id: 'b'.repeat(32), text: SOURCE, reading: READING };
const DOC = documentDetail({ id: 'a'.repeat(32), filename: 'Windows.Markdown', fileType: 'md' });
const BASE = {
  'GET /api/engines': [],
  'GET /api/documents': [],
  'GET /api/preferences': preferences,
  'GET /api/voices': [],
};

function file() {
  return new File([SOURCE], 'Windows.Markdown');
}

function error(code: string, status: number) {
  return json({ error: { code, message: `Problem: ${code}` } }, status);
}

afterEach(() => vi.unstubAllGlobals());

async function openReview(user = userEvent.setup()) {
  const { router } = renderWithApp(<LibraryPage />);
  const picker = await screen.findByTestId<HTMLInputElement>('file-input');
  await user.upload(picker, file());
  const dialog = await screen.findByRole('dialog', { name: 'Review Markdown' });
  return { user, panel: within(dialog), router };
}

async function openEditor() {
  const review = await openReview();
  const source = await review.panel.findByRole<HTMLTextAreaElement>('textbox', {
    name: 'Markdown source',
  });
  return { ...review, source };
}

it('indents a Markdown review draft and uses Escape to leave the editor without losing it', async () => {
  mockApi({ ...BASE, [`POST ${REVIEW}`]: DRAFT });
  const { user, panel, source } = await openEditor();
  const start = SOURCE.indexOf('First line');
  source.focus();
  source.setSelectionRange(start, start);
  await user.tab();
  expect(source).toHaveFocus();
  expect(source).toHaveValue(SOURCE.slice(0, start) + '\u2003' + SOURCE.slice(start));
  await user.keyboard('{Escape}');
  await user.tab();
  expect(panel.getByRole('button', { name: 'Preview changes' })).toHaveFocus();
  expect(source).not.toHaveValue(SOURCE);
});

it('shows actual line breaks, edits and previews, then opens the saved document', async () => {
  const edited = 'First line\nNew second line.\n\nA new paragraph.';
  const { calls } = mockApi({
    ...BASE,
    [`POST ${REVIEW}`]: DRAFT,
    [`POST ${REVIEW}/refresh`]: {
      title: 'Edited draft',
      blocks: [{ kind: 'paragraph', text: 'First line\nNew second line.' }],
      truncated: true,
    },
    [`POST ${REVIEW}/commit`]: DOC,
  });
  const { user, panel, router, source } = await openEditor();
  expect(source).toHaveValue(SOURCE);
  expect(panel.getByRole('heading', { name: 'Original heading' })).toBeVisible();
  const preview = within(panel.getByRole('region', { name: 'Reading preview' }));
  expect(preview.getByText(/First line Second line Third line/).textContent).toBe(
    'First line\nSecond line\nThird line.',
  );
  expect(panel.getByRole('button', { name: 'Preview changes' })).toBeDisabled();
  fireEvent.change(source, { target: { value: edited } });
  expect(panel.getByText('Preview shows the last checked text.')).toBeVisible();
  await user.click(panel.getByRole('button', { name: 'Preview changes' }));
  expect(await panel.findByText('Edited draft')).toBeVisible();
  expect(panel.getByText('Showing the start of this document.')).toBeVisible();
  expect(panel.queryByText('Preview shows the last checked text.')).not.toBeInTheDocument();
  await user.click(panel.getByRole('button', { name: 'Add with edits' }));
  await waitFor(() => expect(router.state.location.pathname).toBe(`/read/${DOC.id}`));
  expect(calls.filter(({ method }) => method === 'POST').map(({ path }) => path)).toEqual([
    REVIEW,
    `${REVIEW}/refresh`,
    `${REVIEW}/commit`,
  ]);
  expect(calls.find(({ path }) => path === REVIEW)?.query.get('filename')).toBe('Windows.Markdown');
  expect(calls.find(({ path }) => path.endsWith('/commit'))?.body).toBe(
    JSON.stringify({ previewId: DRAFT.id, text: edited }),
  );
});

it('retains changes on error, can re-review an expired draft, reset and add unchanged', async () => {
  let previews = 0;
  let commits = 0;
  const newId = 'c'.repeat(32);
  const { calls } = mockApi({
    ...BASE,
    [`POST ${REVIEW}`]: () => ({ ...DRAFT, id: previews++ === 0 ? DRAFT.id : newId }),
    [`POST ${REVIEW}/commit`]: () =>
      commits++ === 0 ? error('markdown_preview_expired', 409) : DOC,
  });
  const { user, panel, router, source } = await openEditor();
  fireEvent.change(source, { target: { value: ' ' } });
  expect(panel.getByRole('button', { name: 'Add with edits' })).toBeDisabled();
  fireEvent.change(source, { target: { value: 'Keep my changes.' } });
  await user.click(panel.getByRole('button', { name: 'Add with edits' }));
  expect(await panel.findByRole('alert')).toHaveTextContent('markdown_preview_expired');
  expect(source).toHaveValue('Keep my changes.');
  await user.click(panel.getByRole('button', { name: 'Review again' }));
  await waitFor(() => expect(previews).toBe(2));
  expect(source).toHaveValue('Keep my changes.');
  await user.click(panel.getByRole('button', { name: 'Reset edits' }));
  expect(source).toHaveValue(SOURCE);
  await user.click(panel.getByRole('button', { name: 'Add to library' }));
  await waitFor(() => expect(router.state.location.pathname).toBe(`/read/${DOC.id}`));
  expect(calls.filter(({ path }) => path.endsWith('/commit')).at(-1)?.body).toBe(
    JSON.stringify({ previewId: newId }),
  );
});

it('lets a host intentionally add the original when an editable draft exceeds the limit', async () => {
  let first = true;
  const { calls } = mockApi({
    ...BASE,
    [`POST ${REVIEW}`]: () => error('markdown_review_limit', 422),
    [`POST ${UPLOAD}`]: () => {
      if (!first) return DOC;
      first = false;
      return { digest: 'a'.repeat(64), characters: null, threshold: 2000000, chapters: [] };
    },
  });
  const { user, panel, router } = await openReview();
  expect(await panel.findByRole('alert')).toHaveTextContent('markdown_review_limit');
  await user.click(panel.getByRole('button', { name: 'Add original' }));
  await user.click(await screen.findByText('Skip file'));
  await user.click(panel.getByRole('button', { name: 'Add original' }));
  await waitFor(() => expect(router.state.location.pathname).toBe(`/read/${DOC.id}`));
  expect(calls.some(({ path }) => path === UPLOAD)).toBe(true);
});

it('can add the original even after editing a preview', async () => {
  const { calls } = mockApi({
    ...BASE,
    [`POST ${REVIEW}`]: DRAFT,
    [`POST ${REVIEW}/commit`]: DOC,
  });
  const { user, panel, router, source } = await openEditor();
  fireEvent.change(source, { target: { value: 'Changes I do not want to keep.' } });
  await user.click(panel.getByRole('button', { name: 'Add original' }));
  await waitFor(() => expect(router.state.location.pathname).toBe(`/read/${DOC.id}`));
  expect(calls.find(({ path }) => path.endsWith('/commit'))?.body).toBe(
    JSON.stringify({ previewId: DRAFT.id }),
  );
});

it('can abandon a dropped file without saving it and start a new review', async () => {
  const { calls } = mockApi({ ...BASE, [`POST ${REVIEW}`]: DRAFT });
  renderWithApp(<LibraryPage />);
  const library = await screen.findByRole('heading', { name: 'Library', level: 1 });
  const drop = () =>
    fireEvent.drop(library, { dataTransfer: { types: ['Files'], files: [file()] } });
  drop();
  const first = await screen.findByRole('dialog', { name: 'Review Markdown' });
  expect(await within(first).findByRole('textbox', { name: 'Markdown source' })).toHaveValue(
    SOURCE,
  );
  await userEvent.setup().keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  drop();
  const second = await screen.findByRole('dialog', { name: 'Review Markdown' });
  await userEvent.setup().click(within(second).getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(calls.some(({ path }) => path.endsWith('/commit') || path === UPLOAD)).toBe(false);
});

it('keeps normal direct Markdown upload available on the network and in batches', async () => {
  const { calls } = mockApi({ ...BASE, [`POST ${UPLOAD}`]: DOC });
  const local = globalThis.location;
  vi.stubGlobal('location', { ...local, hostname: '192.168.1.50' });
  const { router } = renderWithApp(<LibraryPage />);
  const picker = await screen.findByTestId<HTMLInputElement>('file-input');
  await userEvent.setup().upload(picker, file());
  await waitFor(() => expect(router.state.location.pathname).toBe(`/read/${DOC.id}`));
  vi.stubGlobal('location', local);
  renderWithApp(<LibraryPage />);
  const batchPicker = await screen.findByTestId<HTMLInputElement>('file-input');
  await userEvent.setup().upload(batchPicker, [file(), new File(['Text.'], 'another.txt')]);
  expect(await screen.findByText('Added 2 of 2 documents')).toBeVisible();
  const posts = calls.filter(({ method }) => method === 'POST');
  expect(posts.map(({ path }) => path)).toEqual([UPLOAD, UPLOAD, UPLOAD]);
});

it('keeps the review open while saving and finishes the requested import', async () => {
  let finish: (value: typeof DOC) => void = () => undefined;
  mockApi({
    ...BASE,
    [`POST ${REVIEW}`]: DRAFT,
    [`POST ${REVIEW}/commit`]: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  const { user, panel, router } = await openReview();
  await user.click(await panel.findByRole('button', { name: 'Add to library' }));
  await waitFor(() => expect(panel.getByRole('button', { name: 'Cancel' })).toBeDisabled());
  await user.keyboard('{Escape}');
  expect(screen.getByRole('dialog')).toBeVisible();
  await act(async () => finish(DOC));
  await waitFor(() => expect(router.state.location.pathname).toBe(`/read/${DOC.id}`));
});

it('opens the saved source from the Markdown card and saves a revised copy', async () => {
  const latest = '# Most recent source\n\nExisting Markdown edits.';
  const revised = '# A separate copy\n\nOne new line.\nA continuation.';
  const copy = { ...DOC, id: 'e'.repeat(32) };
  const { calls } = mockApi({
    ...BASE,
    'GET /api/documents': [DOC],
    [`POST /api/documents/${DOC.id}/markdown-preview`]: { ...DRAFT, text: latest },
    [`POST ${REVIEW}/commit`]: copy,
  });
  const { router } = renderWithApp(<LibraryPage />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: `Options for ${DOC.title}` }));
  await user.click(screen.getByRole('button', { name: 'Edit Markdown source…' }));
  const editor = within(await screen.findByRole('dialog', { name: 'Edit Markdown source' }));
  expect(editor.getByText(/reading edits, notes, cast and progress stay/)).toBeVisible();
  const text = await editor.findByRole('textbox', { name: 'Markdown source' });
  const save = editor.getByRole('button', { name: 'Save revised copy' });
  expect(text).toHaveValue(latest);
  expect(save).toBeDisabled();
  fireEvent.change(text, { target: { value: revised } });
  expect(save).toBeEnabled();
  expect(editor.queryByRole('button', { name: 'Add original' })).not.toBeInTheDocument();
  await user.click(save);
  await waitFor(() => expect(router.state.location.pathname).toBe(`/read/${copy.id}`));
  expect(calls.filter(({ method }) => method === 'POST').map(({ path }) => path)).toEqual([
    `/api/documents/${DOC.id}/markdown-preview`,
    `${REVIEW}/commit`,
  ]);
  expect(calls.find(({ path }) => path.endsWith('/commit'))?.body).toBe(
    JSON.stringify({ previewId: DRAFT.id, text: revised }),
  );
});

it('does not offer source editing in the Markdown card menu of a paired device', async () => {
  vi.stubGlobal('location', { ...globalThis.location, hostname: '192.168.1.50' });
  const { calls } = mockApi({ ...BASE, 'GET /api/documents': [DOC] });
  renderWithApp(<LibraryPage />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: `Options for ${DOC.title}` }));
  expect(screen.getByRole('button', { name: 'Edit details…' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Edit Markdown source…' })).not.toBeInTheDocument();
  expect(calls.some(({ method }) => method === 'POST')).toBe(false);
});
