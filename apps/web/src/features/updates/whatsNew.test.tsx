// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify when the release notes appear after installing an update.
 * Scope: Version transitions and local browser storage.
 * Does NOT belong: Downloading updates or the complete release history dialog.
 */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { WhatsNew } from './WhatsNew';

beforeEach(() => {
  vi.stubGlobal('__RELEASE_HISTORY__', [
    {
      version: '2.0.0',
      date: null,
      publishedAs: null,
      summary: 'A complete rebuild.',
      sections: [],
    },
  ]);
});

afterEach(() => vi.unstubAllGlobals());

it('opens once after an update to a version with notes', async () => {
  localStorage.setItem('ttsnative.lastSeenVersion', '1.0.0');
  const user = userEvent.setup();
  const { unmount } = render(<WhatsNew version="2.0.0" />);
  const dialog = await screen.findByRole('dialog', { name: 'What’s new in TTSNative 2.0.0' });
  expect(within(dialog).getByText('A complete rebuild.')).toBeInTheDocument();
  await user.click(within(dialog).getByRole('button', { name: 'Continue' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  unmount();
  render(<WhatsNew version="2.0.0" />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(localStorage.getItem('ttsnative.lastSeenVersion')).toBe('2.0.0');
});

it('keeps the last stable release when a development build has no notes', () => {
  localStorage.setItem('ttsnative.lastSeenVersion', '2.0.0');
  render(<WhatsNew version="2.5.0-dev.1+x.y" />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(localStorage.getItem('ttsnative.lastSeenVersion')).toBe('2.0.0');
});

it('stays quiet on first start, when dismissed, and when storage is unavailable', async () => {
  const { unmount } = render(<WhatsNew version="2.0.0" />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(localStorage.getItem('ttsnative.lastSeenVersion')).toBe('2.0.0');
  unmount();
  localStorage.setItem('ttsnative.lastSeenVersion', '1.0.0');
  const second = render(<WhatsNew version="2.0.0" />);
  await userEvent.setup().keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  second.unmount();
  const blocked = () => {
    throw new DOMException('Storage is disabled', 'SecurityError');
  };
  for (const method of ['getItem', 'setItem'] as const) {
    vi.spyOn(Storage.prototype, method).mockImplementation(blocked);
  }
  render(<WhatsNew version="3.0.0" />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('stores an update with no matching notes without opening an empty welcome message', () => {
  localStorage.setItem('ttsnative.lastSeenVersion', '2.0.0');
  render(<WhatsNew version="99.0.0" />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(localStorage.getItem('ttsnative.lastSeenVersion')).toBe('99.0.0');
});
