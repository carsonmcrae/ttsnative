// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the opt-in reader proofreading flow.
 * Scope: Sentence targeting, replay, conflicts, export and retry.
 * Does NOT belong: Server text segmentation or installed audio verification.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { usePlayer } from '@/features/player/PlayerProvider';
import {
  documentDetail,
  json,
  mockReaderApi,
  PlayerSpy,
  renderWithApp,
  sectionText,
} from '@/test/render';
import ReaderPage from './ReaderPage';
import { styles } from '@/test/styledReader';

const book = documentDetail({
  sections: [{ index: 0, title: 'Chapter One', startSegment: 0, segmentCount: 4 }],
});
const base = '/api/documents/' + book.id;
const button = (name: string) => screen.getByRole('button', { name });
const failure = () =>
  json({ error: { code: 'unavailable', message: 'Could not load the edit.' } }, 503);
async function start(fail = false) {
  let version = 0;
  let unavailable = fail;
  const change = vi.fn(() => {
    if (fail) return failure();
    version++;
    return { version, history: [], hasSource: true };
  });
  const { calls } = mockReaderApi(book, {
    ['GET ' + base + '/styles']: styles(),
    ['GET ' + base + '/editor']: () =>
      unavailable ? failure() : { version, history: [], hasSource: true },
    ['GET ' + base + '/sections/0']: () => {
      const content = sectionText(book, 0);
      content.segments[1]!.text = 'Sentence 3.';
      if (version) content.segments[2]!.text = 'Revised.';
      return content;
    },
    ['POST ' + base + '/edits']: change,
  });
  const player = { latest: null as ReturnType<typeof usePlayer> | null };
  const view = renderWithApp(
    <>
      <ReaderPage />
      <PlayerSpy onPlayer={(p) => (player.latest = p)} />
    </>,
    {
      path: '/read/:documentId',
      route: '/read/' + book.id,
    },
  );
  const user = userEvent.setup();
  await screen.findAllByText('Sentence 3.');
  await user.click(button('Proofread'));
  return {
    user,
    player: player.latest!.controller,
    calls,
    ...view,
    retry: () => {
      unavailable = false;
    },
  };
}

it('corrects only the second duplicate, reloads audio there and offers current-text export', async () => {
  const { user, player, calls } = await start();
  const load = vi.spyOn(player, 'load');
  await user.click(screen.getAllByRole('button', { name: 'Sentence 3.' })[1]!);
  const field = await screen.findByLabelText('Edit sentence 3');
  expect(field).toHaveFocus();
  expect(button('Save and replay')).toBeDisabled();
  await user.click(button('Sentence 4.'));
  expect(field).toHaveValue('Sentence 3.');
  fireEvent.change(field, { target: { value: '  ' } });
  expect(button('Save edit')).toBeDisabled();
  fireEvent.change(field, { target: { value: 'Revised.' } });
  await user.click(button('Save and replay'));
  await screen.findByRole('button', { name: 'Revised.' });
  await waitFor(() => expect(load).toHaveBeenCalledWith(expect.anything(), 2, true, true));
  expect(JSON.parse(String(calls.find((c) => c.path.endsWith('/edits'))!.body))).toEqual({
    expectedVersion: 0,
    expectedText: 'Sentence 3. Sentence 3. Sentence 4.',
    sectionIndex: 0,
    paragraphIndex: 1,
    text: 'Sentence 3. Revised. Sentence 4.',
  });
  await user.click(button('Export edits'));
  await screen.findByRole('dialog', { name: 'Export document' });
  expect(screen.getByRole('option', { name: 'Current reading text' })).toHaveProperty(
    'selected',
    true,
  );
});

it('pauses on edit, cancels and saves without starting speech', async () => {
  const { user, player } = await start();
  await user.click(button('Done'));
  await user.click(screen.getAllByText('Sentence 3.')[0]!);
  await user.click(button('Proofread'));
  const pause = vi.spyOn(player, 'pause');
  await user.click(button('Edit current sentence'));
  await screen.findByLabelText('Edit sentence 2');
  expect(pause).toHaveBeenCalled();
  await user.click(button('Cancel'));
  await user.click(button('Edit current sentence'));
  fireEvent.change(await screen.findByLabelText('Edit sentence 2'), {
    target: { value: 'Corrected.' },
  });
  const load = vi.spyOn(player, 'load');
  await user.click(button('Save edit'));
  await screen.findByText(/Edit saved/);
  expect(load).toHaveBeenCalledWith(expect.anything(), expect.any(Number), false, true);
});

it('keeps a correction available to copy on a failed save or new revision', async () => {
  const { user, retry, queryClient } = await start(true);
  await screen.findByText(/Could not load the edit/);
  await user.click(button('Edit current sentence'));
  expect(screen.getByText(/Loading sentence/)).toBeVisible();
  await user.click(button('Cancel'));
  retry();
  await user.click(button('Retry'));
  await user.click(button('Edit current sentence'));
  const field = await screen.findByLabelText('Edit sentence 1');
  fireEvent.change(field, { target: { value: 'Keep this.' } });
  await user.click(button('Save edit'));
  await screen.findByText(/Could not load the edit/);
  expect(field).toHaveValue('Keep this.');
  act(() => {
    queryClient.setQueryData(['documents', book.id, 'editor'], {
      version: 5,
      history: [],
      hasSource: true,
    });
  });
  await screen.findByText(/Copy your correction/);
  expect(button('Save edit')).toBeDisabled();
});
