// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify dialogue tag browsing and mutations through the UI and API.
 * Scope: Add, edit, remove, search, paginate, and handle errors.
 * Does NOT belong: Parser or storage tests.
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { DialogueTagEdit } from '@/api/types';
import { json, mockApi, renderWithApp } from '@/test/render';
import { DialogueSection } from './DialogueSection';

afterEach(() => vi.unstubAllGlobals());

it('renders saved tags separately and updates the list when tags are added, changed or removed', async () => {
  let tags = ['glints'];
  const { calls } = mockApi({
    'GET /api/preferences/dialogue': () => ({ tags }),
    'PATCH /api/preferences/dialogue': (_: URL, init: RequestInit) => {
      const edit = JSON.parse(String(init.body)) as DialogueTagEdit;
      if (edit.action !== 'add') tags = tags.filter((tag) => tag !== edit.tag);
      if (edit.action !== 'remove') tags = [...tags, ...edit.tags.map((tag) => tag.toLowerCase())];
      return { tags };
    },
  });
  renderWithApp(<DialogueSection />);
  const user = userEvent.setup();
  const editor = await screen.findByLabelText('Extra dialogue tags');
  const saved = within(screen.getByRole('list', { name: 'Saved dialogue tags' }));
  const save = screen.getByRole('button', { name: 'Save dialogue tags' });
  expect(saved.getByText('glints')).toBeInTheDocument();
  expect(save).toBeDisabled();
  await user.type(editor, ',  Hisses Softly ');
  await user.click(save);
  expect(await saved.findByText('hisses softly')).toBeInTheDocument();
  expect(editor).toHaveValue('');
  expect(screen.getByText('Dialogue tags saved.')).toBeInTheDocument();

  await user.click(saved.getByRole('button', { name: 'Change glints' }));
  expect(screen.getByLabelText('Edit dialogue tag')).toHaveFocus();
  await user.clear(screen.getByLabelText('Edit dialogue tag'));
  await user.type(screen.getByLabelText('Edit dialogue tag'), 'grins');
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await saved.findByText('grins')).toBeInTheDocument();

  await user.click(saved.getByRole('button', { name: 'Change grins' }));
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByLabelText('Extra dialogue tags')).toHaveValue('');

  await user.type(editor, 'unsaved');
  expect(saved.getByRole('button', { name: 'Change grins' })).toBeDisabled();
  await user.click(saved.getByRole('button', { name: 'Remove hisses softly' }));
  expect(editor).toHaveValue('unsaved');
  await user.click(await saved.findByRole('button', { name: 'Remove grins' }));
  expect(await screen.findByText('No custom dialogue tags yet.')).toBeInTheDocument();
  expect(
    calls.filter((call) => call.method === 'PATCH').map((call) => JSON.parse(String(call.body))),
  ).toEqual([
    { action: 'add', tags: ['Hisses Softly'] },
    { action: 'replace', tag: 'glints', tags: ['grins'] },
    { action: 'remove', tag: 'hisses softly' },
    { action: 'remove', tag: 'grins' },
  ]);
});

it('paginates the saved tags and searches across every page', async () => {
  mockApi({
    'GET /api/preferences/dialogue': { tags: Array.from({ length: 10 }, (_, n) => 'tag ' + n) },
  });
  renderWithApp(<DialogueSection />);
  const user = userEvent.setup();
  const list = within(await screen.findByRole('list', { name: 'Saved dialogue tags' }));
  expect(list.getAllByRole('listitem')).toHaveLength(8);
  expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Next page' }));
  expect(list.getAllByRole('listitem')).toHaveLength(2);
  expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Previous page' }));
  await user.type(screen.getByRole('searchbox', { name: 'Search dialogue tags' }), 'TAG 9');
  expect(list.getAllByRole('listitem')).toHaveLength(1);
  expect(list.getByText('tag 9')).toBeInTheDocument();
  await user.type(screen.getByRole('searchbox', { name: 'Search dialogue tags' }), 'x');
  expect(screen.getByText('No matches.')).toBeInTheDocument();
});

it('reports settings fetch and validation errors', async () => {
  const view = renderWithApp(<DialogueSection />);
  mockApi({
    'GET /api/preferences/dialogue': json(
      { error: { code: 'missing', message: 'Tags could not be read.' } },
      503,
    ),
  });
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  view.unmount();
  mockApi({
    'GET /api/preferences/dialogue': {},
    'PATCH /api/preferences/dialogue': json(
      { error: { code: 'invalid', message: 'Enter a literal word.' } },
      422,
    ),
  });
  renderWithApp(<DialogueSection />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Extra dialogue tags'), '???');
  await user.click(screen.getByRole('button', { name: 'Save dialogue tags' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Enter a literal word.');
});

it('confirms clearing the shared custom vocabulary and sends an empty list', async () => {
  const { calls } = mockApi({
    'GET /api/preferences/dialogue': { tags: ['glints', 'finishes softly'] },
    'PUT /api/preferences/dialogue': { tags: [] },
  });
  renderWithApp(<DialogueSection />, { route: '/?tag=glints' });
  const user = userEvent.setup();
  const open = await screen.findByRole('button', { name: 'Clear custom dialogue tags…' });
  expect(screen.getByRole('searchbox', { name: 'Search dialogue tags' })).toHaveValue('glints');
  await user.click(open);
  const dialog = within(screen.getByRole('dialog', { name: 'Clear custom dialogue tags?' }));
  expect(dialog.getByText(/Remove all custom dialogue tags \(2\)/)).toBeVisible();
  await user.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(calls.some(({ method }) => method === 'PUT')).toBe(false);
  await user.click(open);
  await user.click(await screen.findByRole('button', { name: 'Clear custom dialogue tags' }));
  expect(await screen.findByText('Dialogue tags saved.')).toBeVisible();
  expect(open).toBeDisabled();
  expect(calls.find(({ method }) => method === 'PUT')?.body).toBe('{"tags":[]}');
});
