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
import { desktop } from '@/lib/desktop';
import { documentDetail, mockApi, renderWithApp } from '@/test/render';
import OpenDocumentPage from './OpenDocumentPage';
import ShareTargetPage from './ShareTargetPage';

const openRoute = { path: '/desktop-open', route: '/desktop-open' };

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('imports the selected file once, then opens it in the reader', async () => {
  const doc = documentDetail();
  const { calls } = mockApi({});
  vi.stubGlobal('__TTSNATIVE_DESKTOP__', true);
  const selected = vi.spyOn(desktop, 'openDocumentInfo').mockResolvedValue({ sizeBytes: 100 });
  const take = vi.spyOn(desktop, 'takeOpenDocument').mockResolvedValue({ id: doc.id });
  const { router } = renderWithApp(
    <StrictMode>
      <OpenDocumentPage />
    </StrictMode>,
    openRoute,
  );
  await waitFor(() => expect(router.state.location.pathname).toBe(`/read/${doc.id}`));
  expect(calls.every(({ method }) => method !== 'POST')).toBe(true);
  expect(selected).toHaveBeenCalledTimes(1);
  expect(take).toHaveBeenCalledTimes(1);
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
    const { calls } = mockApi({});
    vi.stubGlobal('__TTSNATIVE_DESKTOP__', true);
    vi.spyOn(desktop, 'openDocumentInfo').mockResolvedValue({ sizeBytes: 100 });
    vi.spyOn(desktop, 'takeOpenDocument').mockRejectedValue(error);
    renderWithApp(<OpenDocumentPage />, openRoute);
    expect(await screen.findByText(message)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Go to the library' })).toHaveAttribute(
      'href',
      '/library',
    );
    expect(calls.every(({ method }) => method !== 'POST')).toBe(true);
  },
);

it('keeps manual upload available in an ordinary browser', () => {
  mockApi({});
  renderWithApp(<OpenDocumentPage />, openRoute);
  expect(screen.getByText(/use upload documents/i)).toBeVisible();
});

it('does not update an abandoned desktop import screen', async () => {
  mockApi({});
  vi.stubGlobal('__TTSNATIVE_DESKTOP__', true);
  let rejectSelection: (reason: string) => void = () => undefined;
  const selection = new Promise<{ sizeBytes: number }>((_resolve, reject) => {
    rejectSelection = reject;
  });
  vi.spyOn(desktop, 'openDocumentInfo').mockReturnValue(selection);
  const { router, unmount } = renderWithApp(<OpenDocumentPage />, openRoute);
  unmount();
  await act(async () => rejectSelection('selection unavailable'));
  expect(router.state.location.pathname).toBe('/desktop-open');
});

it('leaves navigation alone when file information arrives after the import screen closes', async () => {
  mockApi({});
  vi.stubGlobal('__TTSNATIVE_DESKTOP__', true);
  const selection = Promise.resolve({ sizeBytes: 120 * 1024 * 1024 });
  vi.spyOn(desktop, 'openDocumentInfo').mockReturnValue(selection);
  const take = vi.spyOn(desktop, 'takeOpenDocument').mockResolvedValue(documentDetail());
  const { router, unmount } = renderWithApp(<OpenDocumentPage />, openRoute);
  unmount();
  await act(async () => void (await selection));
  expect(take).toHaveBeenCalledOnce();
  expect(router.state.location.pathname).toBe('/desktop-open');
  expect(screen.queryByText('Large file')).not.toBeInTheDocument();
});

it('warns for a large file while continuing the native import and respects navigation', async () => {
  const doc = documentDetail();
  let finish: (value: typeof doc) => void = () => undefined;
  const completed = new Promise<typeof doc>((resolve) => {
    finish = resolve;
  });
  mockApi({});
  vi.stubGlobal('__TTSNATIVE_DESKTOP__', true);
  vi.spyOn(desktop, 'openDocumentInfo').mockResolvedValue({ sizeBytes: 120 * 1024 * 1024 });
  const take = vi.spyOn(desktop, 'takeOpenDocument').mockReturnValue(completed);
  const { router, unmount } = renderWithApp(<OpenDocumentPage />, openRoute);
  expect(await screen.findByText('Large file')).toBeVisible();
  expect(take).toHaveBeenCalledTimes(1);
  unmount();
  await act(async () => finish(doc));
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
