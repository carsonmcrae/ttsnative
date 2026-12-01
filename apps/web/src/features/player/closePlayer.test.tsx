// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the dock confirmation leaves the reader intact until progress is saved.
 * Scope: Cancel, pending and failed close, retry, and navigation after a successful save.
 * Does NOT belong: Progress persistence and the playback controller.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { ClosePlayer } from './ClosePlayer';

const { save } = vi.hoisted(() => ({ save: vi.fn<() => Promise<boolean>>() }));
vi.mock('./PlayerProvider', () => ({ usePlayer: () => ({ closeDocument: save }) }));
beforeEach(() => save.mockReset());

async function start(route = '/read/book') {
  const user = userEvent.setup();
  const client = new QueryClient();
  const router = createMemoryRouter([{ path: '*', element: <ClosePlayer documentId="book" /> }], {
    initialEntries: [route],
  });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const closeButton = screen.getByRole('button', { name: 'Close reader' });
  await user.click(closeButton);
  const confirmation = screen.getByRole('dialog', { name: 'Close reader?' });
  const confirm = within(confirmation).getByRole('button', { name: 'Save and close' });
  return { user, router, closeButton, confirmation, confirm };
}

it('cancels without closing and lets the user retry a failed save', async () => {
  save.mockRejectedValueOnce(new Error('Drive is unavailable.')).mockResolvedValueOnce(true);
  const { user, router, closeButton, confirmation, confirm } = await start();
  await user.click(within(confirmation).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(closeButton).toHaveFocus());
  expect(save).not.toHaveBeenCalled();
  expect(router.state.location.pathname).toBe('/read/book');
  await user.click(closeButton);
  await user.click(screen.getByRole('button', { name: 'Save and close' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Drive is unavailable.');
  expect(router.state.location.pathname).toBe('/read/book');
  expect(confirm).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Save and close' }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/library'));
});

it('waits for a pending save and preserves a newer route', async () => {
  let finish!: (closed: boolean) => void;
  save.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const { user, router, confirmation, confirm } = await start();
  await user.click(confirm);
  expect(confirm).toBeDisabled();
  await user.keyboard('{Escape}');
  expect(confirmation).toBeVisible();
  await act(() => router.navigate('/settings'));
  await act(async () => finish(true));
  await waitFor(() => expect(confirmation).not.toBeInTheDocument());
  expect(router.state.location.pathname).toBe('/settings');
});

it('leaves the reader page open if a different document became active', async () => {
  save.mockResolvedValueOnce(false);
  const { user, router, confirmation, confirm } = await start();
  await user.click(confirm);
  await waitFor(() => expect(confirmation).not.toBeInTheDocument());
  expect(router.state.location.pathname).toBe('/read/book');
});
