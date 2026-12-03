// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify OS-selected document import and the Web Share Target failure screen.
 * Scope: Native streaming import, large-file warning, navigation and recovery.
 * Does NOT belong: Native file associations and service worker transport.
 */
import { act, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { desktop, type OpenDocumentsResult } from '@/lib/desktop';
import { documentDetail, mockApi, renderWithApp } from '@/test/render';
import OpenDocumentPage from './OpenDocumentPage';
import ShareTargetPage from './ShareTargetPage';

const openRoute = { path: '/desktop-open', route: '/desktop-open' };
const emptyBatch: OpenDocumentsResult = {
  lastImportedId: null,
  failedFiles: 0,
  firstFailedFile: null,
  firstFailure: null,
  overflowed: false,
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('imports the selected file once, then opens it in the reader', async () => {
  const doc = documentDetail();
  const { calls } = mockApi({});
  vi.stubGlobal('__TTSNATIVE_DESKTOP__', true);
  const importFiles = vi
    .spyOn(desktop, 'importOpenDocuments')
    .mockResolvedValue({ ...emptyBatch, lastImportedId: doc.id });
  const { router } = renderWithApp(
    <StrictMode>
      <OpenDocumentPage />
    </StrictMode>,
    openRoute,
  );
  await waitFor(() => expect(router.state.location.pathname).toBe(`/read/${doc.id}`));
  expect(calls.every(({ method }) => method !== 'POST')).toBe(true);
  expect(importFiles).toHaveBeenCalledOnce();
});

it.each([
  ['Free up disk space and try again.', 'Free up disk space and try again.'],
  [
    new Error('The selected file is no longer available.'),
    'The selected file is no longer available.',
  ],
])(
  'shows library recovery and the reason when the native import fails with %s',
  async (error, message) => {
    const { calls } = mockApi({
      'POST /api/system/error-references': () => new Response(null, { status: 204 }),
    });
    vi.stubGlobal('__TTSNATIVE_DESKTOP__', true);
    vi.spyOn(desktop, 'importOpenDocuments').mockRejectedValue(error);
    renderWithApp(<OpenDocumentPage />, openRoute);
    expect(await screen.findByText(message)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Go to the library' })).toHaveAttribute(
      'href',
      '/library',
    );
    const id = screen.getByText(/^TTS-[0-9a-f]{16}$/).textContent;
    expect(calls.filter(({ method }) => method === 'POST')).toEqual([
      expect.objectContaining({
        path: '/api/system/error-references',
        body: JSON.stringify({ id, source: 'runtime', code: 'unexpected' }),
      }),
    ]);
  },
);

it('keeps manual upload available in an ordinary browser', () => {
  mockApi({});
  renderWithApp(<OpenDocumentPage />, openRoute);
  expect(screen.getByText(/use upload documents/i)).toBeVisible();
});

it('offers the last successful import and helps recover failed or excess selections', async () => {
  mockApi({});
  vi.stubGlobal('__TTSNATIVE_DESKTOP__', true);
  vi.spyOn(desktop, 'importOpenDocuments').mockResolvedValue({
    lastImportedId: 'last',
    failedFiles: 2,
    firstFailedFile: 'Missing.txt',
    firstFailure: 'The selected document is no longer readable.',
    overflowed: true,
  });
  const { router } = renderWithApp(<OpenDocumentPage />, openRoute);
  expect(await screen.findByText('The selected document is no longer readable.')).toBeVisible();
  expect(screen.getByText('Missing.txt')).toBeVisible();
  expect(screen.getByText(/2 selected files could not be imported/i)).toBeVisible();
  expect(screen.getByText(/the open queue was full/i)).toBeVisible();
  expect(screen.getByRole('link', { name: 'Open last imported document' })).toHaveAttribute(
    'href',
    '/read/last',
  );
  expect(router.state.location.pathname).toBe('/desktop-open');
});

it('explains an empty queue and offers the library', async () => {
  mockApi({});
  vi.stubGlobal('__TTSNATIVE_DESKTOP__', true);
  vi.spyOn(desktop, 'importOpenDocuments').mockResolvedValue(emptyBatch);
  renderWithApp(<OpenDocumentPage />, openRoute);
  expect(await screen.findByText('No document was selected.')).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Report on GitHub' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Go to the library' })).toBeVisible();
});

it('does not update an abandoned desktop import screen', async () => {
  mockApi({});
  vi.stubGlobal('__TTSNATIVE_DESKTOP__', true);
  let rejectImport: (reason: string) => void = () => undefined;
  const selection = new Promise<OpenDocumentsResult>((_resolve, reject) => {
    rejectImport = reject;
  });
  vi.spyOn(desktop, 'importOpenDocuments').mockReturnValue(selection);
  const { router, unmount } = renderWithApp(<OpenDocumentPage />, openRoute);
  unmount();
  await act(async () => rejectImport('selection unavailable'));
  expect(router.state.location.pathname).toBe('/desktop-open');
});

it('leaves navigation alone when a batch resolves after the import screen closes', async () => {
  mockApi({});
  vi.stubGlobal('__TTSNATIVE_DESKTOP__', true);
  const selection = Promise.resolve({ ...emptyBatch, lastImportedId: 'last' });
  const importFiles = vi.spyOn(desktop, 'importOpenDocuments').mockReturnValue(selection);
  const { router, unmount } = renderWithApp(<OpenDocumentPage />, openRoute);
  unmount();
  await act(async () => void (await selection));
  expect(importFiles).toHaveBeenCalledOnce();
  expect(router.state.location.pathname).toBe('/desktop-open');
  expect(screen.queryByText('Large file')).not.toBeInTheDocument();
});

it('warns for a large file while continuing the native import and respects navigation', async () => {
  const doc = documentDetail();
  let finish: (value: OpenDocumentsResult) => void = () => undefined;
  const completed = new Promise<OpenDocumentsResult>((resolve) => {
    finish = resolve;
  });
  mockApi({});
  vi.stubGlobal('__TTSNATIVE_DESKTOP__', true);
  const importFiles = vi.spyOn(desktop, 'importOpenDocuments').mockImplementation((progress) => {
    progress({ sizeBytes: 120 * 1024 * 1024 });
    return completed;
  });
  const { router, unmount } = renderWithApp(<OpenDocumentPage />, openRoute);
  expect(await screen.findByText('Large file')).toBeVisible();
  expect(importFiles).toHaveBeenCalledOnce();
  unmount();
  await act(async () => finish({ ...emptyBatch, lastImportedId: doc.id }));
  expect(router.state.location.pathname).toBe('/desktop-open');
});

it.each([
  ['pair', /pair this phone/i],
  ['upload', /keep ttsnative running/i],
  ['disk', /low on disk space/i],
  ['processing', /exceeded a processing limit/i],
  ['file', /this share could not be read/i],
])('shows share recovery for %s', (reason, message) => {
  mockApi({});
  renderWithApp(<ShareTargetPage />, {
    path: '/share-target',
    route: `/share-target?reason=${reason}`,
  });
  expect(screen.getByText(message)).toBeVisible();
});
