// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise all-results selection without changing hidden documents.
 * Scope: Filter changes, clearing selection and errors in the bulk action bar.
 * Does NOT belong: Testing the server's organization transaction.
 */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { documentDetail, mockApi, renderWithApp } from '@/test/render';
import { LibraryList } from './LibraryList';
import { ALL } from './views';

it('selects all visible matches, clears them and never acts on hidden documents', async () => {
  mockApi({
    'POST /api/library/organize': () =>
      Response.json(
        { error: { code: 'failed', message: 'Cannot update favorites.' } },
        { status: 409 },
      ),
  });
  const user = userEvent.setup();
  const documents = ['Wardens of Time', 'Atlas 1', 'Atlas 2'].map((title, i) =>
    documentDetail({ title, id: String(i).repeat(32) }),
  );
  renderWithApp(
    <LibraryList documents={documents} view={ALL} folders={[]} collections={[]} total={3} />,
  );
  const selectAll = () => screen.getByRole('button', { name: 'Select all' });
  expect(screen.queryByText('Select all')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Select' }));
  expect(selectAll().nextElementSibling).toHaveTextContent('Select');
  await user.click(selectAll());
  expect(screen.getByText('3 selected')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Favorite' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Cannot update favorites.');
  const search = screen.getByRole('searchbox');
  await user.type(search, 'atlas');
  expect(await screen.findByText('2 selected')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Move to folder…' }));
  expect(await screen.findByRole('dialog', { name: 'Move these 2 documents' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await user.click(screen.getByRole('button', { name: 'Clear selection' }));
  expect(screen.getByText('0 selected')).toBeVisible();
  await user.click(selectAll());
  await user.clear(search);
  expect(screen.getByRole('checkbox', { name: 'Select Wardens of Time' })).not.toBeChecked();
  await user.type(search, 'no matches');
  expect(selectAll()).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Done' }));
  expect(screen.queryByText('Select all')).toBeNull();
});
