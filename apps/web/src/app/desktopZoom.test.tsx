// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify Windows app zoom from Appearance and the standard keyboard shortcuts.
 * Scope: The real JavaScript WebView command contract, applied preferences and race-safe feedback.
 * Does NOT belong: Windows WebView rendering or the browser's own zoom.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import {
  AppearanceSection,
  useAppearancePreferences,
} from '@/features/settings/PreferenceSections';
import { DesktopZoomProvider } from './DesktopZoom';

const ZOOM = 'ttsnative.desktop.zoom';

function Appearance() {
  return <AppearanceSection appearance={useAppearancePreferences()} />;
}

function openAppearance(native: boolean, invoke = vi.fn().mockResolvedValue(undefined)) {
  vi.stubGlobal('__TTSNATIVE_DESKTOP__', native);
  vi.stubGlobal('__TAURI_INTERNALS__', {
    invoke,
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
  });
  render(
    <DesktopZoomProvider>
      <Appearance />
    </DesktopZoomProvider>,
  );
  return { invoke, user: userEvent.setup() };
}

function zoomKey(key: string, modifiers: KeyboardEventInit = { ctrlKey: true }) {
  return fireEvent.keyDown(window, { key, cancelable: true, ...modifiers });
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.removeItem(ZOOM);
});

it('leaves zoom controls and browser keyboard events to the browser', () => {
  const { invoke } = openAppearance(false);
  expect(screen.queryByLabelText('App zoom')).not.toBeInTheDocument();
  expect(zoomKey('+')).toBe(true);
  expect(invoke).not.toHaveBeenCalled();
});

it('applies the stored level and saves adjustments from the form and keyboard', async () => {
  localStorage.setItem(ZOOM, '125');
  const { invoke, user } = openAppearance(true);
  const zoom = screen.getByLabelText('App zoom');
  expect(zoom).toHaveValue('125');
  expect(invoke).toHaveBeenLastCalledWith(
    'plugin:webview|set_webview_zoom',
    {
      label: 'main',
      value: 1.25,
    },
    undefined,
  );
  await user.selectOptions(zoom, '175');
  expect(invoke).toHaveBeenLastCalledWith(
    'plugin:webview|set_webview_zoom',
    {
      label: 'main',
      value: 1.75,
    },
    undefined,
  );
  await waitFor(() => expect(localStorage.getItem(ZOOM)).toBe('175'));
  fireEvent.change(zoom, { target: { value: '500' } });
  expect(zoom).toHaveValue('175');
  expect(zoomKey('+', { ctrlKey: false })).toBe(true);
  expect(zoomKey('+', { ctrlKey: true, altKey: true })).toBe(true);
  expect(zoomKey('k')).toBe(true);

  expect(zoomKey('=')).toBe(false);
  expect(zoom).toHaveValue('200');
  const calls = invoke.mock.calls.length;
  expect(zoomKey('+')).toBe(false);
  expect(invoke).toHaveBeenCalledTimes(calls);
  zoomKey('-');
  expect(zoom).toHaveValue('175');
  zoomKey('0');
  expect(zoom).toHaveValue('100');
  await user.selectOptions(zoom, '150');
  await user.click(screen.getByRole('button', { name: 'Restore appearance defaults' }));
  await user.click(screen.getByRole('button', { name: 'Restore appearance' }));
  expect(zoom).toHaveValue('100');
  await waitFor(() => expect(localStorage.getItem(ZOOM)).toBe('100'));
});

it('reports an unavailable zoom and keeps the latest result through overlapping requests', async () => {
  const requests: { resolve: () => void; reject: (error: Error) => void }[] = [];
  const invoke = vi.fn(
    () => new Promise<void>((resolve, reject) => requests.push({ resolve, reject })),
  );
  localStorage.setItem(ZOOM, '1000');
  const { user } = openAppearance(true, invoke);
  const zoom = screen.getByLabelText('App zoom');
  expect(zoom).toHaveValue('100');
  await user.selectOptions(zoom, '150');
  await act(() => requests[1]?.reject(new Error('Zoom unavailable')));
  expect(screen.getByText('Couldn’t change app zoom.')).toBeVisible();
  await act(() => requests[0]?.resolve());
  expect(localStorage.getItem(ZOOM)).toBe('1000');

  await user.selectOptions(zoom, '175');
  await user.selectOptions(zoom, '200');
  await act(() => requests[3]?.resolve());
  expect(localStorage.getItem(ZOOM)).toBe('200');
  expect(screen.queryByText('Couldn’t change app zoom.')).not.toBeInTheDocument();
  await act(() => requests[2]?.reject(new Error('Older request')));
  expect(screen.queryByText('Couldn’t change app zoom.')).not.toBeInTheDocument();
});
