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
  await user.click(screen.getByRole('button', { name: 'More import options' }));
  await user.click(await screen.findByRole('button', { name: 'Review a scanned PDF' }));
  const dialog = await screen.findByRole('dialog', { name: 'Review a scanned PDF' });
  return { user, router, dialog: within(dialog), calls: mocks.calls };
}

describe('reviewing scanned PDF pages', () => {
  it('keeps scanned-PDF review discoverable from the empty Library by keyboard', async () => {
    mockApi({
      'GET /api/engines': [kokoro()],
      'GET /api/preferences': preferences,
      'GET /api/voices': [],
      'GET /api/documents': [],
    });
    const user = userEvent.setup();
    renderWithApp(<LibraryPage />);
    await screen.findByText('Drop a document here to start listening');
    const options = screen.getByRole('button', { name: 'More import options' });
    options.focus();
    await user.keyboard('{Enter}');
    const trigger = await screen.findByRole('button', { name: 'Review a scanned PDF' });
    trigger.focus();
    await user.keyboard('{Enter}');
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
    const picker = dialog.getByLabelText('Choose PDF file');
    const file = pdf();
    Object.defineProperty(file, 'size', { value: 120 * 1024 * 1024 });
    await user.upload(picker, file);
    expect(dialog.getByText('Large file')).toBeVisible();
    expect(picker).toHaveAccessibleDescription(file.name);
    expect(dialog.getByText(file.name, { exact: true })).toBeVisible();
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
    const input = dialog.getByLabelText('Choose PDF file');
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
    await user.upload(dialog.getByLabelText('Choose PDF file'), pdf());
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
    await user.upload(dialog.getByLabelText('Choose PDF file'), pdf());
    await user.click(dialog.getByRole('button', { name: 'Preview pages' }));
    await dialog.findByRole('textbox', { name: 'Page 2 text' });
    await user.click(dialog.getByRole('button', { name: 'Change page range' }));
    expect(dialog.getByLabelText('Last page (optional)')).toHaveValue(null);
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Review a scanned PDF' }),
      ).not.toBeInTheDocument(),
    );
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
    await user.upload(dialog.getByLabelText('Choose PDF file'), pdf());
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
    expect(dialog.queryByLabelText('Choose PDF file')).not.toBeInTheDocument();
    await user.click(dialog.getAllByRole('button', { name: 'Close' })[1] as HTMLButtonElement);
    expect(calls.some(({ method }) => method === 'POST')).toBe(false);
  });
});

describe('reviewing more than one page range', () => {
  it('keeps edited pages separate, rejects overlap, and saves all selected ranges together', async () => {
    const middle = {
      ...DRAFT,
      pages: [...DRAFT.pages, { page: 3, text: 'The third page.' }],
    };
    const first = {
      ...DRAFT,
      id: 'c'.repeat(32),
      pages: [{ page: 1, text: 'The first page.' }],
    };
    let previews = 0;
    const { user, dialog, calls } = await review({
      'POST /api/documents/ocr-preview': () => (previews++ === 0 ? middle : first),
    });
    await user.upload(dialog.getByLabelText('Choose PDF file'), pdf());
    await user.click(dialog.getByRole('button', { name: 'Preview pages' }));
    const pageTwo = await dialog.findByRole('textbox', { name: 'Page 2 text' });
    await user.clear(pageTwo);
    await user.type(pageTwo, 'My corrected page two.');

    await user.click(dialog.getByRole('button', { name: 'Add another range' }));
    expect(dialog.getByLabelText('Choose PDF file')).toBeDisabled();
    expect(dialog.getByLabelText('First page')).toHaveValue(1);
    const last = dialog.getByLabelText('Last page (optional)');
    expect(last).toHaveValue(1);
    await user.clear(last);
    await user.type(last, '2');
    await user.click(dialog.getByRole('button', { name: 'Preview pages' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('overlap a reviewed range');
    expect(previews).toBe(1);

    await user.click(dialog.getByRole('button', { name: 'Back to reviewed pages' }));
    expect(dialog.getByRole('textbox', { name: 'Page 2 text' })).toHaveValue(
      'My corrected page two.',
    );
    await user.click(dialog.getByRole('button', { name: 'Add another range' }));
    await user.click(dialog.getByRole('button', { name: 'Preview pages' }));
    const pageOne = await dialog.findByRole('textbox', { name: 'Page 1 text' });
    expect(pageOne).toHaveValue('The first page.');
    await user.clear(pageOne);
    await user.type(pageOne, 'My corrected page one.');
    const range = dialog.getByLabelText('Reviewed range');
    expect(dialog.getByRole('option', { name: 'Pages 2–3' })).toBeVisible();
    expect(dialog.getByRole('option', { name: 'Page 1' })).toBeVisible();
    await user.selectOptions(range, middle.id);
    expect(dialog.getByRole('textbox', { name: 'Page 2 text' })).toHaveValue(
      'My corrected page two.',
    );
    await user.click(dialog.getByRole('button', { name: 'Add to library' }));
    await waitFor(() =>
      expect(calls.find(({ path }) => path === COMMIT)?.body).toBe(
        JSON.stringify({
          previewId: middle.id,
          pages: ['My corrected page two.', 'The third page.'],
          additionalRanges: [{ previewId: first.id, pages: ['My corrected page one.'] }],
        }),
      ),
    );
  });

  it('starts the next page after complete ranges and retains overlapping page edits on replacement', async () => {
    const initial = { ...DRAFT, pages: [{ page: 1, text: 'Text to correct.' }] };
    const replacement = {
      ...DRAFT,
      id: 'd'.repeat(32),
      pages: [
        { page: 1, text: 'Tesseract output again.' },
        { page: 2, text: 'New page.' },
      ],
    };
    let previews = 0;
    const { user, dialog } = await review({
      'POST /api/documents/ocr-preview': () => (previews++ === 0 ? initial : replacement),
    });
    await user.upload(dialog.getByLabelText('Choose PDF file'), pdf());
    await user.click(dialog.getByRole('button', { name: 'Preview pages' }));
    const edit = await dialog.findByRole('textbox', { name: 'Page 1 text' });
    await user.clear(edit);
    await user.type(edit, 'Better wording.');
    await user.click(dialog.getByRole('button', { name: 'Add another range' }));
    expect(dialog.getByLabelText('First page')).toHaveValue(2);
    expect(dialog.getByLabelText('Last page (optional)')).toHaveValue(null);
    await user.click(dialog.getByRole('button', { name: 'Back to reviewed pages' }));
    await user.click(dialog.getByRole('button', { name: 'Change page range' }));
    await user.click(dialog.getByRole('button', { name: 'Preview pages' }));
    expect(await dialog.findByRole('textbox', { name: 'Page 2 text' })).toHaveValue('New page.');
    expect(dialog.getByRole('textbox', { name: 'Page 1 text' })).toHaveValue('Better wording.');
    expect(dialog.queryByLabelText('Reviewed range')).not.toBeInTheDocument();
  });
});
