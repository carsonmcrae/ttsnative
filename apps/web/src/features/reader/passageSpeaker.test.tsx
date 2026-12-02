// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the reader’s shortcut for correcting the speaker of a specific quote.
 * Scope: Exact selection, targeted response and override, undo, and return of keyboard focus.
 * Does NOT belong: Document-wide search, inference, or voice assignment.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { mockReaderApi, renderWithApp } from '@/test/render';
import {
  openStyledReader,
  selectSentences,
  sentence,
  styledDoc,
  styles,
} from '@/test/styledReader';
import { usePassageSpeaker } from './usePassageSpeaker';

const path = `/api/documents/${styledDoc.id}/cast/review`;

afterEach(() => vi.unstubAllGlobals());

it('opens only the selected sentence and undoes a correction to its exact quote', async () => {
  const target = { start: 1, end: 13, text: 'Here she is.' };
  const audioPath = `/api/documents/${styledDoc.id}/segments/2/audio`;
  let manualSpeaker: string | null = null;
  const { calls, controller } = openStyledReader(styles(), {
    [`GET ${path}`]: (url: URL) => {
      expect(url.searchParams.get('index')).toBe('2');
      const quote = { ...target, speaker: manualSpeaker, manualSpeaker };
      return {
        lines: [
          {
            index: 2,
            text: '“Here she is.”',
            speaker: null,
            suggestedSpeaker: null,
            source: 'unassigned',
            quotes: [{ ...quote, source: manualSpeaker ? 'manual' : 'unassigned' }],
          },
        ],
        total: 1,
        pageSize: 20,
      };
    },
    [`PUT ${path}/2`]: (_: URL, init: RequestInit) => {
      manualSpeaker = (JSON.parse(String(init.body)) as { speaker: string | null }).speaker;
      return new Response(null, { status: 204 });
    },
    [`GET ${audioPath}`]: () =>
      new Response('audio', { headers: { 'X-Audio-Url': '/api/audio/' + '4'.repeat(64) } }),
  });
  const user = userEvent.setup();
  const first = await screen.findByText('Sentence 2.', { selector: '.reader-seg' });
  const passage = sentence('Sentence 3.');
  selectSentences(first, passage);
  expect(screen.queryByRole('button', { name: 'Correct speaker' })).not.toBeInTheDocument();
  selectSentences(passage, passage);
  const shortcut = await screen.findByRole('button', { name: 'Correct speaker' });
  expect(fireEvent.mouseDown(shortcut)).toBe(false);
  await user.click(shortcut);

  const dialog = within(await screen.findByRole('dialog', { name: 'Correct speaker' }));
  const quote = await dialog.findByLabelText('Speaker for quote 1 of sentence 3');
  expect(dialog.queryByRole('search')).not.toBeInTheDocument();
  expect(dialog.queryByRole('button', { name: /Show .* in reader/ })).not.toBeInTheDocument();
  await user.selectOptions(quote, 'name:Nicole');
  expect(await dialog.findByText('Manual · Nicole')).toBeInTheDocument();
  const undo = dialog.getByRole('button', { name: 'Undo correction' });
  await waitFor(() => expect(undo).toBeEnabled());
  await user.click(undo);
  await waitFor(() => expect(quote).toHaveValue('automatic'));
  const changes = calls
    .filter(({ method, path: targetPath }) => method === 'PUT' && targetPath === `${path}/2`)
    .map(({ body }) => JSON.parse(String(body)) as unknown);
  expect(changes).toEqual([
    { quote: target, speaker: 'Nicole', expectedSpeaker: null },
    { quote: target, speaker: null, expectedSpeaker: 'Nicole' },
  ]);
  const pause = vi.spyOn(controller(), 'pause');
  await user.click(dialog.getByRole('button', { name: 'Preview sentence 3' }));
  expect(await dialog.findByRole('button', { name: 'Stop preview' })).toBeInTheDocument();
  expect(pause).toHaveBeenCalledTimes(1);
  expect(calls.some(({ path }) => path === audioPath)).toBe(true);
  await user.keyboard('{Escape}');
  await waitFor(() => expect(passage).toHaveFocus());
});

it('can inspect the current sentence from the cast and explains when there is no dialogue', async () => {
  openStyledReader(styles(), {
    [`GET ${path}`]: (url: URL) => {
      expect(url.searchParams.get('index')).toBe('0');
      return { lines: [], total: 0, pageSize: 20 };
    },
  });
  const user = userEvent.setup();
  await screen.findByText('Sentence 1.', { selector: '.reader-seg' });
  await user.click(await screen.findByRole('button', { name: 'Voices & effects' }));
  await user.click(
    await screen.findByRole('button', { name: 'Correct speaker for the sentence being read' }),
  );
  const dialog = within(await screen.findByRole('dialog', { name: 'Correct speaker' }));
  expect(await dialog.findByText(/No quoted dialogue was detected/)).toBeInTheDocument();
  expect(dialog.queryByRole('combobox')).not.toBeInTheDocument();
});

it('can close the correction if the affected section is no longer mounted', async () => {
  function CorrectionLauncher() {
    const textRoot = useRef<HTMLElement>(null);
    const correction = usePassageSpeaker(styledDoc.id, textRoot, () => undefined);
    return (
      <>
        <button type="button" onClick={() => correction.open(2)}>
          Open correction
        </button>
        {correction.dialog}
      </>
    );
  }
  mockReaderApi(styledDoc, {
    [`GET ${path}`]: { lines: [], total: 0, pageSize: 20 },
    [`GET /api/documents/${styledDoc.id}/characters`]: [],
  });
  renderWithApp(<CorrectionLauncher />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Open correction' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Correct speaker' }));
  await dialog.findByText(/No quoted dialogue was detected/);
  await user.click(dialog.getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
