// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the native title bar follows internal page history and delegates window actions.
 * Scope: The app's React router and WebView history availability, driven by DOM events.
 * Does NOT belong: Native drag, resize or capability behavior on Windows.
 */
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { desktop } from '@/lib/desktop';
import { documentDetail, mockApi, renderWithApp } from '@/test/render';
import { DesktopTitleBar } from './DesktopTitleBar';

class PageHistory extends EventTarget {
  canGoBack = false;
  canGoForward = false;

  set(back: boolean, forward: boolean) {
    this.canGoBack = back;
    this.canGoForward = forward;
    this.dispatchEvent(new Event('currententrychange'));
  }
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function openTitleBar(nativeWindow = true) {
  const { router } = renderWithApp(<DesktopTitleBar nativeWindow={nativeWindow} />, {
    path: '*',
    route: '/library?view=recent',
  });
  return {
    router,
    user: userEvent.setup(),
    previous: screen.getByRole('button', { name: 'Go back' }),
    next: screen.getByRole('button', { name: 'Go forward' }),
  };
}

it('goes backward and forward through the exact internal locations', async () => {
  mockApi({});
  const history = new PageHistory();
  vi.stubGlobal('navigation', history);
  const { router, user, previous, next } = openTitleBar();
  expect(previous).toBeDisabled();
  expect(next).toBeDisabled();
  await act(() => router.navigate('/settings#playback'));
  act(() => history.set(true, false));
  expect(await screen.findByText('Settings')).toBeVisible();
  await user.click(previous);
  expect(router.state.location).toMatchObject({ pathname: '/library', search: '?view=recent' });
  act(() => history.set(false, true));
  await user.click(next);
  expect(router.state.location).toMatchObject({ pathname: '/settings', hash: '#playback' });
});

it('keeps window controls available when the WebView has no history API', async () => {
  mockApi({});
  vi.stubGlobal('navigation', undefined);
  const windowAction = vi.spyOn(desktop, 'windowAction').mockResolvedValue();
  renderWithApp(<DesktopTitleBar />);
  const user = userEvent.setup();
  expect(screen.getByText('TTSNative')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Go back' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Go forward' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Minimize window' }));
  await user.click(screen.getByRole('button', { name: 'Maximize or restore window' }));
  await user.click(screen.getByRole('button', { name: 'Close window' }));
  expect(windowAction.mock.calls).toEqual([['minimize'], ['toggleMaximize'], ['close']]);
});

it('offers local browser history without native controls', async () => {
  mockApi({});
  vi.stubGlobal('navigation', undefined);
  const browserHistory = vi.spyOn(window.history, 'state', 'get').mockReturnValue({ idx: 0 });
  const { router, user, previous, next } = openTitleBar(false);
  expect(previous).toBeDisabled();
  expect(next).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Close window' })).not.toBeInTheDocument();
  browserHistory.mockReturnValue({ idx: 1 });
  await act(() => router.navigate('/settings#about'));
  expect(previous).toBeEnabled();
  browserHistory.mockReturnValue({ idx: 0 });
  await user.click(previous);
  expect(router.state.location.search).toBe('?view=recent');
  expect(next).toBeEnabled();
  browserHistory.mockReturnValue({ idx: 1 });
  await user.click(next);
  expect(router.state.location.hash).toBe('#about');
});

it('shows the current document title across reader locations and keeps other page titles', async () => {
  const first = documentDetail({ title: 'The Clockmaker’s Manuscript' });
  const second = documentDetail({ id: 'd'.repeat(32), title: 'Another manuscript' });
  const { calls } = mockApi({
    [`GET /api/documents/${first.id}`]: first,
    [`GET /api/documents/${second.id}`]: second,
  });
  const { router } = openTitleBar(false);
  expect(screen.getByText('Library')).toBeVisible();
  expect(calls.filter((call) => call.path.startsWith('/api/documents/'))).toEqual([]);
  await act(() => router.navigate(`/read/${first.id}`));
  expect(await screen.findByTitle(first.title)).toHaveTextContent(first.title);
  await act(() => router.navigate(`/read/${first.id}?sentence=2`));
  expect(screen.getByTitle(first.title)).toBeVisible();
  await act(() => router.navigate(`/read/${second.id}`));
  expect(await screen.findByTitle(second.title)).toBeVisible();
  await act(() => router.navigate('/exports'));
  expect(screen.getByTitle('Exports')).toBeVisible();
  expect(screen.queryByTitle(second.title)).not.toBeInTheDocument();
  await act(() => router.navigate('/simple-tts'));
  expect(screen.getByTitle('Simple TTS')).toBeVisible();
});
