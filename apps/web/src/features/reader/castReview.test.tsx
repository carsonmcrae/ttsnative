// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify that readers can inspect and correct a cast without changing the manuscript.
 * Scope: Reader entry point, review paging, suggested candidates, correction and error feedback.
 * Does NOT belong: Screenshot comparisons or speech synthesis.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { CastReviewLine } from '@/api/types';
import { mockApi, renderWithApp } from '@/test/render';
import { openStyledReader, styledDoc, styles } from '@/test/styledReader';
import { CastReview } from './CastReview';

const path = `/api/documents/${styledDoc.id}/cast/review`;
const unassigned: CastReviewLine = {
  index: 2,
  text: '“Here she is.”',
  speaker: null,
  suggestedSpeaker: 'Marcus',
  source: 'unassigned',
};
const detected: CastReviewLine = {
  index: 3,
  text: 'Nicole says, “Come in.”',
  speaker: 'Nicole',
  suggestedSpeaker: null,
  source: 'detected',
};

afterEach(() => vi.unstubAllGlobals());

it('opens review in the reader and corrects a line using a nearby clue', async () => {
  let line = unassigned;
  const { calls } = openStyledReader(styles(), {
    [`GET ${path}`]: (url: URL) => {
      const onlyUnassigned = url.searchParams.get('unassigned') === 'true';
      const secondPage = url.searchParams.get('offset') === '2';
      if (secondPage) return { lines: [], total: 3, pageSize: 2 };
      const lines = onlyUnassigned
        ? line.source === 'unassigned'
          ? [line]
          : []
        : [line, detected];
      return { lines, total: onlyUnassigned ? lines.length : 3, pageSize: 2 };
    },
    [`PUT ${path}/2`]: (_: URL, init: RequestInit) => {
      const { speaker } = JSON.parse(String(init.body)) as { speaker: string | null };
      line =
        speaker === null
          ? unassigned
          : { ...unassigned, speaker: speaker || null, source: 'manual' };
      return new Response(null, { status: 204 });
    },
  });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Voices & effects' }));
  await user.click(screen.getByRole('button', { name: 'Review dialogue' }));
  const review = within(screen.getByRole('region', { name: 'Review dialogue' }));
  expect(await review.findByText(/Nearby clue: Marcus/)).toBeInTheDocument();
  expect(review.getByText('Detected · Nicole')).toBeInTheDocument();
  await user.click(review.getByRole('button', { name: 'Next page' }));
  await user.click(await review.findByRole('button', { name: 'Previous page' }));

  const choice = await review.findByLabelText('Speaker for sentence 3');
  await user.selectOptions(choice, 'name:Marcus');
  expect(await review.findByText('Manual · Marcus')).toBeInTheDocument();
  await user.selectOptions(choice, 'name:');
  expect(await review.findByText('Manual', { exact: true })).toBeInTheDocument();
  await user.selectOptions(choice, 'automatic');
  expect(await review.findByText(/Nearby clue: Marcus/)).toBeInTheDocument();
  await user.selectOptions(review.getByLabelText('Show lines'), 'unassigned');
  await waitFor(() => expect(review.queryByText('Detected · Nicole')).not.toBeInTheDocument());
  expect(
    calls
      .filter((call) => call.method === 'PUT' && call.path === `${path}/2`)
      .map((call) => JSON.parse(String(call.body))),
  ).toEqual([{ speaker: 'Marcus' }, { speaker: '' }, { speaker: null }]);
  await user.click(screen.getByRole('button', { name: 'Review dialogue' }));
  expect(screen.queryByRole('region', { name: 'Review dialogue' })).not.toBeInTheDocument();
});

it('reports a failed correction and a failed review fetch', async () => {
  const refused = { error: { message: 'Cannot update the speaker.', code: 'refused' } };
  mockApi({
    [`GET ${path}`]: (url: URL) =>
      url.searchParams.get('unassigned') === 'true'
        ? { lines: [], total: 0, pageSize: 2 }
        : { lines: [unassigned], total: 1, pageSize: 2 },
    [`PUT ${path}/2`]: () => new Response(JSON.stringify(refused), { status: 409 }),
  });
  const view = renderWithApp(<CastReview documentId={styledDoc.id} onChanged={vi.fn()} />);
  const user = userEvent.setup();
  await user.selectOptions(await screen.findByLabelText('Speaker for sentence 3'), 'name:Marcus');
  expect(await screen.findByRole('alert')).toHaveTextContent('Cannot update the speaker.');
  await user.selectOptions(screen.getByLabelText('Show lines'), 'unassigned');
  expect(await screen.findByText('No matching dialogue on this page.')).toBeInTheDocument();
  view.unmount();

  mockApi({});
  renderWithApp(<CastReview documentId={styledDoc.id} onChanged={vi.fn()} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('GET /api/documents');
});
