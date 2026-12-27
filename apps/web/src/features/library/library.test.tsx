// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Tests for the library screen: adding documents, the document list and deleting.
 * Scope: File picker and drag-and-drop uploads (pre-checks, progress, success, dismissable errors),
 *   pasting text with a title, the sample, loading-error retry, document cards (facts, progress,
 *   delete with confirmation, unloading the player) and the "continue listening" rule.
 * Does NOT belong: Server-side extraction errors (src/test/screens.test.tsx covers one).
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DocumentSummary } from '@/api/types';
import type { usePlayer } from '@/features/player/PlayerProvider';
import {
  documentDetail,
  json,
  kokoro,
  mockApi,
  PlayerSpy,
  preferences,
  renderWithApp,
} from '@/test/render';
import LibraryPage from './LibraryPage';

afterEach(() => vi.unstubAllGlobals());

const base = {
  'GET /api/engines': [kokoro()],
  'GET /api/preferences': preferences,
  'GET /api/voices': [],
};

const progress = (percent: number) => ({
  segmentIndex: 1,
  voiceId: null,
  updatedAt: '2026-10-19T11:00:00+00:00',
  percent,
});

function renderLibrary() {
  const latest: { player: ReturnType<typeof usePlayer> | null } = { player: null };
  const view = renderWithApp(
    <>
      <LibraryPage />
      <PlayerSpy onPlayer={(player) => (latest.player = player)} />
    </>,
  );
  return { user: userEvent.setup(), latest, ...view };
}

const pdf = (name = 'notes.pdf', content = '%PDF-1.4') =>
  new File([content], name, { type: 'application/pdf' });

const uploadRequest = ({ method, path }: { method: string; path: string }) =>
  method === 'POST' && path === '/api/documents/upload';

/** An empty library with pasting mocked; returns the toolbar's Paste text button. */
async function openEmptyLibraryPaste() {
  const { calls } = mockApi({
    ...base,
    'GET /api/documents': [],
    'POST /api/documents/text': documentDetail({ fileType: 'paste' }),
  });
  const { user } = renderLibrary();
  await screen.findByText('Drop a document here to start listening');
  const emptyStatePaste = screen.getByRole('button', { name: 'Paste text' });
  return { calls, user, emptyStatePaste };
}

describe('Adding documents', () => {
  it('offers included books in an empty library when they are enabled', async () => {
    mockApi({
      ...base,
      'GET /api/documents': [],
      'GET /api/library/works/settings': {
        enabled: true,
        bundled: true,
        bundledCount: 1,
        bundledBytes: 1024,
        downloadedCount: 0,
        downloadedBytes: 0,
        libraryCount: 0,
        libraryBytes: 0,
      },
    });
    renderLibrary();
    expect(await screen.findByRole('link', { name: 'Browse the included books' })).toBeVisible();
  });

  it('rejects unsupported files before uploading and lets the error be dismissed', async () => {
    const { calls } = mockApi({ ...base, 'GET /api/documents': [] });
    renderLibrary();
    const user = userEvent.setup({ applyAccept: false }); // pick a file the dialog would hide
    const [input] = await screen.findAllByTestId('file-input');
    await user.upload(input as HTMLInputElement, new File(['x'], 'tool.exe'));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("“tool.exe” isn't a supported format.");
    await user.click(within(alert).getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(calls.some(uploadRequest)).toBe(false);
  });

  it('warns while importing a large document, then opens it', async () => {
    let finish: () => void = () => undefined;
    mockApi({
      ...base,
      'GET /api/documents': [],
      'POST /api/documents/upload': () =>
        new Promise((resolve) => {
          finish = () => resolve(documentDetail({ id: 'b'.repeat(32) }));
        }),
    });
    const { user, router } = renderLibrary();
    const click = vi.spyOn(HTMLInputElement.prototype, 'click');
    const [upload] = await screen.findAllByRole('button', { name: 'Upload documents' });
    (upload as HTMLElement).focus();
    await user.keyboard('{Enter}');
    expect(click).toHaveBeenCalled();
    const [input] = screen.getAllByTestId('file-input');
    fireEvent.change(input as HTMLInputElement, { target: { files: [] } }); // picker cancelled
    const book = pdf('Big Book.pdf');
    Object.defineProperty(book, 'size', { value: 120 * 1024 * 1024 });
    await user.upload(input as HTMLInputElement, book);
    expect(await screen.findByText('Large file')).toBeVisible();
    expect(screen.getByRole('status', { name: 'Document import progress' })).toHaveTextContent(
      'Reading Big Book.pdf…',
    );
    act(() => finish());
    await waitFor(() => expect(router.state.location.pathname).toBe(`/read/${'b'.repeat(32)}`));
  });

  it('accepts files dropped anywhere on the page and ignores other drags', async () => {
    const { calls } = mockApi({
      ...base,
      'GET /api/documents': [],
      'POST /api/documents/upload': documentDetail(),
    });
    renderLibrary();
    const page = await screen.findByRole('heading', { level: 1, name: 'Library' });
    const files = (list: File[]) => ({ dataTransfer: { types: ['Files'], files: list } });
    fireEvent.dragEnter(page, { dataTransfer: { types: ['text/plain'], files: [] } });
    fireEvent.dragEnter(page);
    expect(screen.queryByText('Drop to add to your library')).not.toBeInTheDocument();
    fireEvent.dragEnter(page, files([]));
    fireEvent.dragOver(page, files([]));
    expect(screen.getByText('Drop to add to your library')).toBeInTheDocument();
    fireEvent.dragLeave(page, files([]));
    expect(screen.queryByText('Drop to add to your library')).not.toBeInTheDocument();
    fireEvent.drop(page, { dataTransfer: { types: ['text/plain'], files: [] } });
    fireEvent.drop(page, files([]));
    fireEvent.dragEnter(page, files([]));
    fireEvent.drop(page, files([pdf('dropped.pdf')]));
    expect(screen.queryByText('Drop to add to your library')).not.toBeInTheDocument();
    await waitFor(() => expect(calls.some(uploadRequest)).toBe(true));
  });

  it('connects the upload error to the original server report', async () => {
    mockApi({
      ...base,
      'GET /api/documents': [],
      'POST /api/documents/upload': () => {
        const failure = json({ error: { code: 'scanned_pdf', message: 'No text layer.' } }, 422);
        failure.headers.set('X-Error-ID', 'TTS-abcdef1234567890');
        return failure;
      },
    });
    const { user } = renderLibrary();
    const [input] = await screen.findAllByTestId('file-input');
    await user.upload(input as HTMLInputElement, pdf('scan.pdf'));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No text layer.');
    expect(alert).toHaveTextContent('TTS-abcdef1234567890');
  });

  it('imports a picker selection in order, continues past bad files, and links to the documents', async () => {
    const { calls } = mockApi({
      ...base,
      'GET /api/documents': [],
      'POST /api/documents/upload': (url: URL) =>
        url.searchParams.get('filename') === 'scan.pdf'
          ? json({ error: { code: 'scanned_pdf', message: 'This PDF has no text layer.' } }, 422)
          : documentDetail(),
    });
    const { router } = renderLibrary();
    const user = userEvent.setup({ applyAccept: false });
    const [input] = await screen.findAllByTestId('file-input');
    expect(input).toHaveAttribute('multiple');
    await user.upload(input as HTMLInputElement, [
      pdf('first.pdf'),
      new File(['x'], 'unsupported.bin'),
      pdf('scan.pdf'),
      pdf('last.pdf'),
    ]);

    expect(await screen.findByText('Added 2 of 4 documents')).toBeVisible();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'first.pdf',
      expect.stringContaining("“unsupported.bin” isn't a supported format."),
      expect.stringMatching(/^scan\.pdf: This PDF has no text layer\.Error ID/),
      'last.pdf',
    ]);
    expect(calls.filter(uploadRequest).map((call) => call.query.get('filename'))).toEqual([
      'first.pdf',
      'scan.pdf',
      'last.pdf',
    ]);
    expect(router.state.location.pathname).toBe('/');
    await user.click(screen.getByRole('link', { name: 'last.pdf' }));
    expect(router.state.location.pathname).toMatch(/^\/read\//);
  });

  it('accepts all dropped files, using only one request at a time and preserving repeated selections', async () => {
    let finish: (() => void) | undefined;
    let first = true;
    const { calls } = mockApi({
      ...base,
      'GET /api/documents': [],
      'POST /api/documents/upload': () => {
        if (!first) return documentDetail({ id: 'b'.repeat(32) });
        first = false;
        return new Promise((resolve) => {
          finish = () => resolve(documentDetail());
        });
      },
    });
    renderLibrary();
    const page = await screen.findByRole('heading', { level: 1, name: 'Library' });
    const drop = (list: File[]) =>
      fireEvent.drop(page, { dataTransfer: { types: ['Files'], files: list } });
    drop([pdf('same-name.pdf'), pdf('same-name.pdf', '%PDF-1.7')]);
    expect(await screen.findByText('File 1 of 2', { exact: false })).toBeVisible();
    expect(screen.getAllByRole('button', { name: 'Upload documents' })[0]).toBeDisabled();
    fireEvent.dragEnter(page, { dataTransfer: { types: ['Files'] } });
    expect(screen.getByText('Wait for the current upload to finish')).toBeVisible();
    drop([pdf('while-busy.pdf')]);
    expect(calls.filter(uploadRequest)).toHaveLength(1);
    act(() => finish?.());
    expect(await screen.findByText('Added 2 of 2 documents')).toBeVisible();
    expect(screen.getAllByRole('link', { name: 'same-name.pdf' })).toHaveLength(2);
    expect(calls.filter(uploadRequest)).toHaveLength(2);
  });

  it('stops the queue when the paired device budget is reached', async () => {
    const { calls } = mockApi({
      ...base,
      'GET /api/documents': [],
      'POST /api/documents/upload': json(
        { error: { code: 'lan_busy', message: 'Wait before adding more files.' } },
        429,
      ),
    });
    const { user } = renderLibrary();
    const [input] = await screen.findAllByTestId('file-input');
    await user.upload(input as HTMLInputElement, [pdf('one.pdf'), pdf('two.pdf')]);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Added 0 of 2 documents');
    expect(alert).toHaveTextContent('one.pdf: Wait before adding more files.');
    expect(alert).toHaveTextContent('Skipped 1 from this selection.');
    expect(calls.filter(uploadRequest)).toHaveLength(1);
  });

  it.each([1, 2])(
    'finishes only the active request when leaving a %i-file selection',
    async (count) => {
      let finish: (() => void) | undefined;
      const { calls } = mockApi({
        ...base,
        'GET /api/documents': [],
        'POST /api/documents/upload': () =>
          new Promise((resolve) => {
            finish = () => resolve(documentDetail());
          }),
      });
      const { user, router } = renderLibrary();
      const [input] = await screen.findAllByTestId('file-input');
      await user.upload(
        input as HTMLInputElement,
        [pdf('one.pdf'), pdf('two.pdf')].slice(0, count),
      );
      expect(await screen.findByRole('status')).toHaveTextContent('Reading one.pdf…');
      await act(() => router.navigate('/elsewhere'));
      await act(async () => finish?.());
      expect(router.state.location.pathname).toBe('/elsewhere');
      expect(calls.filter(uploadRequest)).toHaveLength(1);
    },
  );

  it('pastes text with an optional title, and can be cancelled', async () => {
    const { calls, user, emptyStatePaste } = await openEmptyLibraryPaste();
    await user.click(emptyStatePaste);
    let dialog = await screen.findByRole('dialog', { name: 'Paste text' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(emptyStatePaste);
    dialog = await screen.findByRole('dialog', { name: 'Paste text' });
    await user.type(within(dialog).getByLabelText('Title (optional)'), '  Notes  ');
    await user.type(within(dialog).getByLabelText('Text'), 'Hello.');
    expect(within(dialog).getByText('6 characters')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Add to library' }));
    await waitFor(() =>
      expect(calls.find((call) => call.method === 'POST')?.body).toBe(
        '{"text":"Hello.","speechMarks":false,"title":"Notes"}',
      ),
    );
  });

  it('can read speech marks in pasted text, explaining them when turned on', async () => {
    const { calls, user, emptyStatePaste } = await openEmptyLibraryPaste();
    await user.click(emptyStatePaste);
    const dialog = await screen.findByRole('dialog', { name: 'Paste text' });
    expect(within(dialog).queryByText('{sound laugh}')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('checkbox', { name: /Use speech marks/ }));
    expect(within(dialog).getByText('{sound laugh}')).toBeInTheDocument();
    await user.click(within(dialog).getByLabelText('Text'));
    await user.paste('Wait {pause 2s} now.');
    await user.click(within(dialog).getByRole('button', { name: 'Add to library' }));
    await waitFor(() =>
      expect(calls.find((call) => call.method === 'POST')?.body).toBe(
        '{"text":"Wait {pause 2s} now.","speechMarks":true}',
      ),
    );
  });

  it('explains when pasted text or the sample cannot be added', async () => {
    mockApi({
      ...base,
      'GET /api/documents': [],
      // A fresh response per request: a Response body can only be read once.
      'POST /api/documents/text': () =>
        json({ error: { code: 'empty', message: 'No words.' } }, 422),
    });
    const { user } = renderLibrary();
    await user.click(await screen.findByRole('button', { name: 'Try a sample' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No words.');
    const [headerPaste] = screen.getAllByRole('button', { name: 'Paste text' });
    await user.click(headerPaste as HTMLElement);
    const dialog = await screen.findByRole('dialog', { name: 'Paste text' });
    await user.type(within(dialog).getByLabelText('Text'), '…');
    await user.click(within(dialog).getByRole('button', { name: 'Add to library' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('No words.');
  });

  it('opens the sample after adding it', async () => {
    mockApi({
      ...base,
      'GET /api/documents': [],
      'POST /api/documents/text': documentDetail({ id: 'c'.repeat(32) }),
    });
    const { user, router } = renderLibrary();
    await user.click(await screen.findByRole('button', { name: 'Try a sample' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/read/${'c'.repeat(32)}`));
  });
});

describe('Document list', () => {
  it('offers folder and collection management from the compact toolbar', async () => {
    mockApi({ ...base, 'GET /api/documents': [documentDetail()] });
    const { user } = renderLibrary();
    const open = await screen.findByRole('button', { name: 'Organize library' });
    await user.click(open);
    const dialog = await screen.findByRole('dialog', { name: 'Organize library' });
    expect(within(dialog).getByRole('button', { name: 'New collection' })).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'New folder' })).toBeVisible();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(open).toHaveFocus());
  });

  it('retries after the library fails to load', async () => {
    let fail = true;
    mockApi({
      ...base,
      'GET /api/documents': () =>
        fail ? json({ error: { code: 'db_locked', message: 'The library is busy.' } }, 503) : [],
    });
    const { user } = renderLibrary();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The library is busy.');
    fail = false;
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Drop a document here to start listening')).toBeInTheDocument();
  });

  it('describes each document and offers to continue only an unfinished one', async () => {
    const summary = (overrides: Partial<DocumentSummary>): DocumentSummary => ({
      ...documentDetail(),
      ...overrides,
    });
    mockApi({
      ...base,
      'GET /api/documents': [
        summary({ id: '1'.repeat(32), title: 'Finished', progress: progress(100) }),
        summary({
          id: '2'.repeat(32),
          title: 'Short note',
          fileType: 'txt',
          pageCount: null,
          sectionCount: 1,
          estimatedSeconds: 20,
        }),
      ],
    });
    renderLibrary();
    const list = await screen.findByRole('list');
    expect(screen.queryByRole('region', { name: 'Continue listening' })).not.toBeInTheDocument();
    expect(
      within(list).getByText(/Text · 2.3 MB · 1 section · < 1 min listen/),
    ).toBeInTheDocument();
    expect(within(list).getByText('New')).toBeInTheDocument();
    expect(screen.getByText('2 documents', { selector: 'output' })).toBeInTheDocument();
  });

  it('deletes a document after confirmation and stops it if it is playing', async () => {
    const doc = documentDetail();
    const other = documentDetail({ id: 'd'.repeat(32), title: 'Other' });
    const { calls } = mockApi({
      ...base,
      'GET /api/documents': [doc, other],
      [`GET /api/documents/${doc.id}/media`]: [],
      'DELETE /api/documents/': new Response(null, { status: 204 }),
      'PUT /api/documents/': {},
    });
    const { user, latest } = renderLibrary();
    await screen.findByRole('list');
    await act(() => latest.player?.controller.load(doc, 0, false));
    const deleteFromMenu = async (title: string) => {
      await user.click(screen.getByRole('button', { name: `Options for ${title}` }));
      await user.click(await screen.findByRole('button', { name: 'Delete…' }));
    };
    await deleteFromMenu('Other');
    let confirm = await screen.findByRole('dialog', { name: 'Delete this document?' });
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(latest.player?.state.document?.id).toBe(doc.id);
    await deleteFromMenu('The Lighthouse');
    confirm = await screen.findByRole('dialog', { name: 'Delete this document?' });
    expect(confirm).toHaveTextContent('“The Lighthouse” and its reading progress');
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(latest.player?.state.document).toBeNull());
    expect(calls.filter((call) => call.method === 'DELETE').map((call) => call.path)).toEqual([
      `/api/documents/${other.id}`,
      `/api/documents/${doc.id}`,
    ]);
  });
});
