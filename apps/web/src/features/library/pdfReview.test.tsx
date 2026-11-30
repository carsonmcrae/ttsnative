// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the scanned PDF review from the Library through the page editor.
 * Scope: Range and file validation, cancellation, API errors, edited page submission and phone guidance.
 * Does NOT belong: OCR recognition or server-side bounds.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as host from '@/features/lan/LanIndicator';
import { documentDetail, json, kokoro, mockApi, preferences, renderWithApp } from '@/test/render';
import LibraryPage from './LibraryPage';

const PREVIEW = '/api/documents/ocr-preview';
const COMMIT = `${PREVIEW}/commit`;
const DOCUMENT = 'b'.repeat(32);
const DRAFT = {
  id: 'a'.repeat(32),
  pageCount: 50,
  pages: [{ page: 2, text: 'Worde here.' }],
  warnings: ['Check the recognized text.'],
};
const pdf = (name = 'book.pdf', data = '%PDF-1.4') => new File([data], name);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function review(routes: Record<string, unknown> = {}) {
  const mocks = mockApi({
    'GET /api/engines': [kokoro()],
    'GET /api/preferences': preferences,
    'GET /api/voices': [],
    'GET /api/documents': [],
    [`POST ${PREVIEW}`]: DRAFT,
    [`POST ${COMMIT}`]: documentDetail({ id: DOCUMENT }),
    ...routes,
  });
  const user = userEvent.setup({ applyAccept: false });
  const { router } = renderWithApp(<LibraryPage />);
  const [trigger] = await screen.findAllByRole('button', { name: 'Review a scanned PDF' });
  await user.click(trigger as HTMLButtonElement);
  const dialog = await screen.findByRole('dialog', { name: 'Review a scanned PDF' });
  return { user, router, dialog: within(dialog), calls: mocks.calls };
}

describe('reviewing scanned PDF pages', () => {
  it('opens from the empty library prompt as well as the toolbar', async () => {
    mockApi({
      'GET /api/engines': [kokoro()],
      'GET /api/preferences': preferences,
      'GET /api/voices': [],
      'GET /api/documents': [],
    });
    const user = userEvent.setup();
    renderWithApp(<LibraryPage />);
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: 'Review a scanned PDF' })).toHaveLength(2),
    );
    const trigger = screen.getAllByRole('button', { name: 'Review a scanned PDF' }).at(-1);
    expect(trigger).toBeVisible();
    await user.click(trigger as HTMLElement);
    expect(await screen.findByRole('dialog', { name: 'Review a scanned PDF' })).toBeVisible();
  });

  it('previews the range, keeps edits after a save error and stores corrected text on retry', async () => {
    let interrupted = true;
    const { user, dialog, router, calls } = await review({
      [`POST ${COMMIT}`]: () => {
        if (!interrupted) return documentDetail({ id: DOCUMENT });
        interrupted = false;
        return json({ error: { code: 'document_limit', message: 'The library is full.' } }, 409);
      },
    });
    const submit = dialog.getByRole('button', { name: 'Preview pages' });
    expect(submit).toBeDisabled();
    await user.upload(dialog.getByLabelText('PDF file'), pdf());
    const first = dialog.getByLabelText('First page');
    await user.clear(first);
    await user.type(first, '2');
    await user.type(dialog.getByLabelText('Last page (optional)'), '2');
    await user.click(submit);
    const edit = await dialog.findByRole('textbox', { name: 'Page 2 text' });
    expect(edit).toHaveValue('Worde here.');
    expect(dialog.getByText('Check the recognized text.')).toBeVisible();
    const request = calls.find(({ path, method }) => method === 'POST' && path === PREVIEW);
    expect(request?.query.toString()).toBe('filename=book.pdf&firstPage=2&lastPage=2');
    expect(calls.some(({ path }) => path === COMMIT)).toBe(false);
    await user.clear(edit);
    const save = dialog.getByRole('button', { name: 'Add to library' });
    expect(save).toBeDisabled();
    await user.type(edit, 'Words here.');
    await user.click(save);
    expect(await dialog.findByRole('alert')).toHaveTextContent('The library is full.');
    expect(edit).toHaveValue('Words here.');
    await user.click(save);
    await waitFor(() => expect(router.state.location.pathname).toBe(`/read/${DOCUMENT}`));
    expect(calls.filter(({ path }) => path === COMMIT).map(({ body }) => body)).toEqual(
      Array(2).fill(JSON.stringify({ previewId: DRAFT.id, pages: ['Words here.'] })),
    );
  });

  it('validates file and page limits before submitting a preview', async () => {
    const { user, dialog, calls } = await review();
    const submit = dialog.getByRole('button', { name: 'Preview pages' });
    const input = dialog.getByLabelText('PDF file');
    await user.upload(input, pdf());
    await user.upload(input, []);
    expect(submit).toBeDisabled();
    const form = (input as HTMLInputElement).form as HTMLFormElement;
    fireEvent.submit(form);
    await user.upload(input, pdf('not.pdf.txt'));
    await user.click(submit);
    expect(dialog.getByRole('alert')).toHaveTextContent('Choose a PDF.');
    await user.upload(input, pdf('empty.pdf', ''));
    await user.click(submit);
    expect(dialog.getByRole('alert')).toHaveTextContent('is empty');
    await user.upload(input, pdf());
    const first = dialog.getByLabelText('First page');
    const last = dialog.getByLabelText('Last page (optional)');
    await user.clear(first);
    await user.type(first, '0');
    await user.click(submit);
    expect(dialog.getByRole('alert')).toHaveTextContent('starting at 1');
    await user.clear(first);
    await user.type(first, '2');
    await user.type(last, '1');
    await user.click(submit);
    expect(dialog.getByRole('alert')).toHaveTextContent('at or after the first');
    await user.clear(last);
    await user.type(last, '30');
    await user.click(submit);
    expect(dialog.getByRole('alert')).toHaveTextContent('at most 20 pages');
    expect(calls.some(({ method }) => method === 'POST')).toBe(false);
  });

  it('keeps the other pages when correcting text on one page', async () => {
    const { user, dialog, calls } = await review({
      [`POST ${PREVIEW}`]: {
        ...DRAFT,
        pages: [...DRAFT.pages, { page: 3, text: 'Keep this page.' }],
      },
    });
    await user.upload(dialog.getByLabelText('PDF file'), pdf());
    await user.click(dialog.getByRole('button', { name: 'Preview pages' }));
    const chosen = await dialog.findByRole('textbox', { name: 'Page 2 text' });
    await user.clear(chosen);
    await user.type(chosen, 'New page text.');
    expect(dialog.getByRole('textbox', { name: 'Page 3 text' })).toHaveValue('Keep this page.');
    await user.click(dialog.getByRole('button', { name: 'Add to library' }));
    await waitFor(() =>
      expect(calls.find(({ path }) => path === COMMIT)?.body).toBe(
        JSON.stringify({ previewId: DRAFT.id, pages: ['New page text.', 'Keep this page.'] }),
      ),
    );
  });

  it('can change the range or cancel without writing library data', async () => {
    const { user, dialog, calls } = await review();
    await user.upload(dialog.getByLabelText('PDF file'), pdf());
    await user.click(dialog.getByRole('button', { name: 'Preview pages' }));
    await dialog.findByRole('textbox', { name: 'Page 2 text' });
    await user.click(dialog.getByRole('button', { name: 'Change page range' }));
    expect(dialog.getByLabelText('Last page (optional)')).toHaveValue(null);
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(calls.find(({ path }) => path === PREVIEW)?.query.get('lastPage')).toBeNull();
    expect(calls.some(({ path }) => path === COMMIT)).toBe(false);
  });

  it('shows why a scan could not be read and allows another attempt', async () => {
    const { user, dialog } = await review({
      [`POST ${PREVIEW}`]: json(
        { error: { code: 'scanned_pdf', message: 'Install Tesseract OCR first.' } },
        422,
      ),
    });
    await user.upload(dialog.getByLabelText('PDF file'), pdf());
    await user.click(dialog.getByRole('button', { name: 'Preview pages' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent('Install Tesseract OCR first.');
    expect(dialog.getByRole('button', { name: 'Preview pages' })).toBeEnabled();
  });

  it('explains that a phone must use the computer to review pages without calling the API', async () => {
    vi.spyOn(host, 'onThisComputer').mockReturnValue(false);
    const { dialog, calls, user } = await review();
    expect(
      dialog.getByText(
        'Previewing and correcting scanned pages is available on the computer running TTSNative.',
      ),
    ).toBeVisible();
    expect(dialog.queryByLabelText('PDF file')).not.toBeInTheDocument();
    await user.click(dialog.getAllByRole('button', { name: 'Close' })[1] as HTMLButtonElement);
    expect(calls.some(({ method }) => method === 'POST')).toBe(false);
  });
});
