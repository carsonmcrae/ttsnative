// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify permanent manuscript removal through the Writing Desk.
 * Scope: Confirmation, cancellation, errors and retry.
 * Does NOT belong: Server-side archive and export persistence.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { json, mockApi, renderWithApp } from '@/test/render';
import ManuscriptsPage from './ManuscriptsPage';

const INITIAL = {
  id: 'a'.repeat(32),
  title: 'The Tin Roof',
  chapterCount: 1,
  wordCount: 5,
  revision: 1,
  updatedAt: '2026-12-02T00:00:00Z',
};
const BASE = '/api/manuscripts';
const PATH = BASE + '/' + INITIAL.id;

function open(routes: Record<string, unknown>, route: string) {
  const api = mockApi(routes);
  renderWithApp(<ManuscriptsPage />, { path: '/write/:manuscriptId?', route });
  return { ...api, user: userEvent.setup() };
}
const refused = (message: string) => json({ error: { code: 'refused', message } }, 503);

it('confirms deletion, keeps the card after refusal, and permits a retry', async () => {
  let present = true;
  let blocked = true;
  const { user, calls } = open(
    {
      [`GET ${BASE}`]: () => (present ? [INITIAL] : []),
      [`DELETE ${PATH}`]: () => {
        if (blocked) return refused('The draft could not be removed.');
        present = false;
        return new Response(null, { status: 204 });
      },
    },
    '/write',
  );
  const remove = await screen.findByRole('button', { name: `Delete ${INITIAL.title}` });
  await user.click(remove);
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByText(/version history/)).toHaveTextContent('external backups stay in place');
  await user.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(calls.filter(({ method }) => method === 'DELETE')).toHaveLength(0);
  await user.click(remove);
  await user.click(screen.getByRole('button', { name: 'Delete manuscript' }));
  expect(await screen.findByText('The draft could not be removed.')).toBeVisible();
  blocked = false;
  await user.click(screen.getByRole('button', { name: 'Delete manuscript' }));
  expect(await screen.findByText('No manuscripts yet')).toBeVisible();
  expect(
    calls
      .filter(({ method }) => method === 'DELETE')
      .map(({ query }) => query.get('expected_revision')),
  ).toEqual(['1', '1']);
});

it('keeps the confirmation visible while manuscript removal is pending', async () => {
  let release!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    release = resolve;
  });
  const { user, calls } = open(
    { [`GET ${BASE}`]: [INITIAL], [`DELETE ${PATH}`]: () => pending },
    '/write',
  );
  await user.click(await screen.findByRole('button', { name: `Delete ${INITIAL.title}` }));
  const dialog = screen.getByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: 'Delete manuscript' }));
  await user.keyboard('{Escape}');
  expect(dialog).toBeVisible();
  expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();
  expect(calls.filter(({ method }) => method === 'DELETE')).toHaveLength(1);
  release(new Response(null, { status: 204 }));
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
});
