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
import { mockApi, renderWithApp } from '@/test/render';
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

it('goes backward and forward through the exact internal locations', async () => {
  mockApi({});
  const history = new PageHistory();
  vi.stubGlobal('navigation', history);
  const { router } = renderWithApp(<DesktopTitleBar />, {
    path: '*',
    route: '/library?view=recent',
  });
  const user = userEvent.setup();
  const previous = screen.getByRole('button', { name: 'Go back' });
  const next = screen.getByRole('button', { name: 'Go forward' });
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
