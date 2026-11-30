// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify OS-selected document import and the Web Share Target failure screen.
 * Scope: Desktop payload validation, a single upload, navigation and recovery.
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
  const { calls } = mockApi({ 'POST /api/documents/upload': doc });
  const selected = new TextEncoder().encode('Picked file.txt\u0000The contents.').buffer;
  vi.stubGlobal('__TTSNATIVE_DESKTOP__', true);
  const take = vi.spyOn(desktop, 'takeOpenDocument').mockResolvedValue(selected);
  const { router } = renderWithApp(
    <StrictMode>
      <OpenDocumentPage />
    </StrictMode>,
    openRoute,
  );
  await waitFor(() => expect(router.state.location.pathname).toBe(`/read/${doc.id}`));
  const uploads = calls.filter(({ method }) => method === 'POST');
  expect(uploads).toHaveLength(1);
  expect(uploads[0]?.query.get('filename')).toBe('Picked file.txt');
  expect(take).toHaveBeenCalledTimes(1);
});

it.each([
  [
    'malformed payload',
    new TextEncoder().encode('missing separator').buffer,
    'selected document could not be opened',
  ],
  [
    'oversized filename',
    new TextEncoder().encode('a'.repeat(1025) + '\u0000x').buffer,
    'selected document could not be opened',
  ],
  ['native refusal', 'No document was selected.', 'No document was selected.'],
])('shows library recovery for a %s', async (_case, result, message) => {
  const { calls } = mockApi({});
  vi.stubGlobal('__TTSNATIVE_DESKTOP__', true);
  const take = vi.spyOn(desktop, 'takeOpenDocument');
  if (typeof result === 'string') take.mockRejectedValue(result);
  else take.mockResolvedValue(result);
  renderWithApp(<OpenDocumentPage />, openRoute);
  expect(await screen.findByText(new RegExp(message))).toBeVisible();
  expect(screen.getByRole('link', { name: 'Go to the library' })).toHaveAttribute(
    'href',
    '/library',
  );
  expect(calls.every(({ method }) => method !== 'POST')).toBe(true);
});

it('keeps manual upload available in an ordinary browser', () => {
  mockApi({});
  renderWithApp(<OpenDocumentPage />, openRoute);
  expect(screen.getByText(/use upload documents/i)).toBeVisible();
});

it('does not update an abandoned desktop import screen', async () => {
  mockApi({});
  vi.stubGlobal('__TTSNATIVE_DESKTOP__', true);
  let rejectSelection: (reason: string) => void = () => undefined;
  const selection = new Promise<ArrayBuffer>((_resolve, reject) => {
    rejectSelection = reject;
  });
  vi.spyOn(desktop, 'takeOpenDocument').mockReturnValue(selection);
  const { router, unmount } = renderWithApp(<OpenDocumentPage />, openRoute);
  unmount();
  await act(async () => rejectSelection('selection unavailable'));
  expect(router.state.location.pathname).toBe('/desktop-open');
});

it('finishes a requested import without redirecting a reader who left the screen', async () => {
  const doc = documentDetail();
  let finish: (value: typeof doc) => void = () => undefined;
  const completed = new Promise<typeof doc>((resolve) => {
    finish = resolve;
  });
  const { calls } = mockApi({ 'POST /api/documents/upload': () => completed });
  vi.stubGlobal('__TTSNATIVE_DESKTOP__', true);
  vi.spyOn(desktop, 'takeOpenDocument').mockResolvedValue(
    new TextEncoder().encode('Picked file.txt\u0000The contents.').buffer,
  );
  const { router, unmount } = renderWithApp(<OpenDocumentPage />, openRoute);
  await waitFor(() => expect(calls.some(({ method }) => method === 'POST')).toBe(true));
  unmount();
  await act(async () => finish(doc));
  expect(router.state.location.pathname).toBe('/desktop-open');
});

it.each([
  ['pair', /pair this phone/i],
  ['upload', /keep ttsnative running/i],
])('shows share recovery for %s', (reason, message) => {
  mockApi({});
  renderWithApp(<ShareTargetPage />, {
    path: '/share-target',
    route: `/share-target?reason=${reason}`,
  });
  expect(screen.getByText(message)).toBeVisible();
});
