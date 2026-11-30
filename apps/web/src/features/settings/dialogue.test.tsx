// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify dialogue recognition settings through the editor and API.
 * Scope: Saved values, clearing the custom vocabulary, and feedback for rejected edits.
 * Does NOT belong: Parser or storage tests.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { json, mockApi, renderWithApp } from '@/test/render';
import { DialogueSection } from './DialogueSection';

afterEach(() => vi.unstubAllGlobals());

it('saves, normalizes and removes literal dialogue tags', async () => {
  const { calls } = mockApi({
    'GET /api/preferences/dialogue': { tags: ['glints'] },
    'PUT /api/preferences/dialogue': (_: URL, init: RequestInit) => {
      const { tags } = JSON.parse(String(init.body)) as { tags: string[] };
      return { tags: tags.map((tag) => tag.toLowerCase()) };
    },
  });
  renderWithApp(<DialogueSection />);
  const user = userEvent.setup();
  const editor = await screen.findByLabelText('Extra dialogue tags');
  const save = screen.getByRole('button', { name: 'Save dialogue tags' });
  expect(editor).toHaveValue('glints');
  expect(save).toBeDisabled();
  await user.type(editor, ',  Hisses Softly ');
  await user.click(save);
  expect(await screen.findByText('Dialogue tags saved.')).toBeInTheDocument();
  expect(editor).toHaveValue('glints\nhisses softly');
  await user.clear(editor);
  await user.click(save);
  await waitFor(() => expect(save).toBeDisabled());
  expect(
    calls.filter((call) => call.method === 'PUT').map((call) => JSON.parse(String(call.body))),
  ).toEqual([{ tags: ['glints', 'Hisses Softly'] }, { tags: [] }]);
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
    'PUT /api/preferences/dialogue': json(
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
