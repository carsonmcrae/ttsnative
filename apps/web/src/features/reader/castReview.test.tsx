// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify that readers can inspect and correct a cast without changing the manuscript.
 * Scope: Reader entry point, review paging, suggested candidates, correction and error feedback.
 * Does NOT belong: Screenshot comparisons or speech synthesis.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { CastReviewLine } from '@/api/types';
import { json, mockApi, renderWithApp } from '@/test/render';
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

function reviewProps() {
  return {
    documentId: styledDoc.id,
    voiceId: 'kokoro:af_heart',
    pace: 1.2,
    sections: [
      { index: 0, title: 'Threshold' },
      { index: 1, title: 'The lantern' },
    ],
    onChanged: vi.fn(),
    onPreview: vi.fn(),
    onJump: vi.fn(),
  };
}

async function openReview(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Voices & effects' }));
  await user.click(screen.getByRole('button', { name: 'Review dialogue' }));
}

function correctionBodies(calls: ReturnType<typeof mockApi>['calls']) {
  return calls
    .filter((call) => call.method === 'PUT' && call.path === `${path}/2`)
    .map((call) => JSON.parse(String(call.body)) as unknown);
}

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
  await openReview(user);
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
  const toggle = review.getByRole('button', { name: 'Filters' });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(review.queryByRole('combobox', { name: 'Show lines' })).not.toBeInTheDocument();
  await user.click(toggle);
  await user.selectOptions(review.getByLabelText('Show lines'), 'unassigned');
  await waitFor(() => expect(review.queryByText('Detected · Nicole')).not.toBeInTheDocument());
  await user.click(toggle);
  expect(toggle).toHaveAccessibleName('Filters, 1 active');
  expect(review.queryByText('Detected · Nicole')).not.toBeInTheDocument();
  expect(correctionBodies(calls)).toEqual([
    { speaker: 'Marcus', expectedSpeaker: null },
    { speaker: '', expectedSpeaker: 'Marcus' },
    { speaker: null, expectedSpeaker: '' },
  ]);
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
  const view = renderWithApp(<CastReview {...reviewProps()} />);
  const user = userEvent.setup();
  await user.selectOptions(await screen.findByLabelText('Speaker for sentence 3'), 'name:Marcus');
  expect(await screen.findByRole('alert')).toHaveTextContent('Cannot update the speaker.');
  await user.click(screen.getByRole('button', { name: 'Filters' }));
  await user.selectOptions(screen.getByLabelText('Show lines'), 'unassigned');
  expect(await screen.findByText('No matching dialogue on this page.')).toBeInTheDocument();
  view.unmount();

  mockApi({});
  renderWithApp(<CastReview {...reviewProps()} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('GET /api/documents');
});

it('finds dialogue across sections and keeps the quote context with its location', async () => {
  const props = reviewProps();
  const line = {
    ...unassigned,
    before: 'The lantern flickered.',
    after: 'Nicole set it down.',
    sectionIndex: 1,
    sectionTitle: 'The lantern',
    evidence: 'nearby_action',
  };
  const exchange = {
    ...detected,
    detectedSpeakers: ['Nicole', 'Marcus'],
    evidence: 'speech_tag',
  };
  const { calls } = mockApi({
    [`GET ${path}`]: (url: URL) => {
      const section = url.searchParams.get('section');
      const onSecondPage = url.searchParams.get('offset') === '1';
      return {
        lines: section === '0' ? [] : [onSecondPage ? exchange : line],
        total: 40,
        pageSize: 1,
      };
    },
  });
  renderWithApp(<CastReview {...props} />);
  const user = userEvent.setup();
  expect(await screen.findByText('The lantern flickered.')).toBeInTheDocument();
  expect(screen.getByText('Nicole set it down.')).toBeInTheDocument();
  expect(screen.getByText(/The lantern · Unassigned · Nearby action/)).toBeInTheDocument();
  expect(screen.getByText('Showing 1–1 of 40 dialogue lines.')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next page' }));
  expect(await screen.findByText('Showing 2–2 of 40 dialogue lines.')).toBeInTheDocument();
  expect(screen.getByText('Detected · Nicole, Marcus · Direct speech tag')).toBeInTheDocument();
  expect(
    screen.getByText('Choosing one speaker here applies to all quotes in this sentence.'),
  ).toBeInTheDocument();
  await user.type(screen.getByRole('searchbox', { name: 'Dialogue text or speaker' }), ' Marcus ');
  await user.keyboard('{Enter}');
  expect(await screen.findByText('Showing 1–1 of 40 dialogue lines.')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Filters' }));
  await user.selectOptions(screen.getByLabelText('Chapter or section'), '0');
  expect(await screen.findByText('No matching dialogue on this page.')).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Chapter or section'), 'all');
  await user.click(await screen.findByRole('button', { name: 'Show sentence 3 in reader' }));
  expect(props.onJump).toHaveBeenCalledWith(2, 1);
  const searches = calls.filter((call) => call.path === path).map((call) => call.query);
  expect(searches.some((search) => search.get('offset') === '1')).toBe(true);
  expect(
    searches.some((search) => search.get('q') === 'Marcus' && search.get('offset') === '0'),
  ).toBe(true);
  expect(searches.some((search) => search.get('section') === '0')).toBe(true);
});

it('undoes and redoes saved corrections without overwriting another window’s change', async () => {
  let line = unassigned;
  const props = reviewProps();
  const { calls } = mockApi({
    [`GET ${path}`]: () => ({ lines: [line], total: 1, pageSize: 50 }),
    [`PUT ${path}/2`]: (_: URL, init: RequestInit) => {
      const { speaker, expectedSpeaker } = JSON.parse(String(init.body)) as {
        speaker: string | null;
        expectedSpeaker: string | null;
      };
      const current = line.source === 'manual' ? (line.speaker ?? '') : null;
      if (expectedSpeaker !== current)
        return json(
          { error: { message: 'Speaker changed in another window.', code: 'speaker_changed' } },
          409,
        );
      line =
        speaker === null
          ? unassigned
          : { ...unassigned, source: 'manual', speaker: speaker || null };
      return new Response(null, { status: 204 });
    },
  });
  renderWithApp(<CastReview {...props} />);
  const user = userEvent.setup();
  const undo = screen.getByRole('button', { name: 'Undo correction' });
  const redo = screen.getByRole('button', { name: 'Redo correction' });
  expect(undo).toBeDisabled();
  expect(redo).toBeDisabled();
  await user.selectOptions(await screen.findByLabelText('Speaker for sentence 3'), 'name:Marcus');
  expect(await screen.findByText('Manual · Marcus')).toBeInTheDocument();
  await waitFor(() => expect(undo).toBeEnabled());
  await user.click(undo);
  expect(await screen.findByText(/Nearby clue: Marcus/)).toBeInTheDocument();
  await waitFor(() => expect(redo).toBeEnabled());
  await user.click(redo);
  expect(await screen.findByText('Manual · Marcus')).toBeInTheDocument();
  await waitFor(() => expect(props.onChanged).toHaveBeenCalledTimes(3));
  line = { ...line, speaker: 'Nicole' };
  await user.click(undo);
  expect(await screen.findByRole('alert')).toHaveTextContent('Speaker changed in another window.');
  expect(await screen.findByText('Manual · Nicole')).toBeInTheDocument();
  expect(undo).toBeDisabled();
  expect(redo).toBeDisabled();
  expect(correctionBodies(calls)).toEqual([
    { speaker: 'Marcus', expectedSpeaker: null },
    { speaker: null, expectedSpeaker: 'Marcus' },
    { speaker: 'Marcus', expectedSpeaker: null },
    { speaker: null, expectedSpeaker: 'Marcus' },
  ]);
});

it('corrects individual quotes, leaves neighboring speech alone, and refreshes changed text', async () => {
  const first = { start: 0, end: 5, text: '“Go.”' };
  const second = { start: 24, end: 30, text: '“Now?”' };
  const firstAuto = {
    ...first,
    speaker: 'Nicole',
    manualSpeaker: null,
    source: 'detected',
  } as const;
  const secondAuto = {
    ...second,
    speaker: null,
    manualSpeaker: null,
    source: 'unassigned',
  } as const;
  let quotes: NonNullable<CastReviewLine['quotes']> = [firstAuto, secondAuto];
  const { calls } = mockApi({
    [`GET ${path}`]: () => ({
      lines: [
        {
          ...detected,
          index: 2,
          text: '“Go.” Then Marcus asks, “Now?”',
          suggestedSpeaker: 'Marcus',
          quotes,
        },
        { ...detected, speaker: 'Nicole', source: 'manual', quotes: [firstAuto] },
      ],
      total: 2,
      pageSize: 50,
    }),
    [`PUT ${path}/2`]: (_: URL, init: RequestInit) => {
      const { speaker, quote, expectedSpeaker } = JSON.parse(String(init.body)) as {
        speaker: string | null;
        quote: typeof first;
        expectedSpeaker: string | null;
      };
      const current = quotes.find(
        ({ start, end, text }) => start === quote.start && end === quote.end && text === quote.text,
      );
      if (!current)
        return json({ error: { message: 'That quote has changed.', code: 'quote_changed' } }, 409);
      expect(expectedSpeaker).toBe(current.manualSpeaker);
      const original = quote.start === first.start ? firstAuto : secondAuto;
      const next =
        speaker === null
          ? original
          : {
              ...current,
              manualSpeaker: speaker,
              speaker: speaker || null,
              source: 'manual' as const,
            };
      quotes = quotes.map((item) => (item.start === quote.start ? next : item));
      return new Response(null, { status: 204 });
    },
  });
  renderWithApp(<CastReview {...reviewProps()} />);
  const user = userEvent.setup();
  const firstChoice = await screen.findByLabelText('Speaker for quote 1 of sentence 3');
  const secondChoice = screen.getByLabelText('Speaker for quote 2 of sentence 3');
  expect(screen.queryByLabelText('Speaker for sentence 3')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Speaker for sentence 4')).toHaveValue('name:Nicole');
  const legacyQuote = screen.getByLabelText('Speaker for quote 1 of sentence 4');
  expect(
    within(legacyQuote).getByRole('option', { name: 'Use sentence attribution' }),
  ).toBeVisible();
  expect(screen.getByText('Sentence attribution · Nicole')).toBeInTheDocument();
  expect(within(firstChoice).getByRole('option', { name: 'Automatic attribution' })).toBeVisible();
  expect(screen.getByText(second.text)).toBeInTheDocument();
  expect(firstChoice).toHaveValue('automatic');
  expect(secondChoice).toHaveValue('automatic');

  await user.selectOptions(firstChoice, 'name:');
  await waitFor(() => expect(firstChoice).toHaveValue('name:'));
  await waitFor(() => expect(firstChoice).toBeEnabled());
  expect(secondChoice).toHaveValue('automatic');
  await user.selectOptions(firstChoice, 'automatic');
  await waitFor(() => expect(firstChoice).toHaveValue('automatic'));
  await waitFor(() => expect(secondChoice).toBeEnabled());

  await user.selectOptions(secondChoice, 'name:Marcus');
  expect(await screen.findByText('Manual · Marcus')).toBeInTheDocument();
  expect(firstChoice).toHaveValue('automatic');
  const undo = screen.getByRole('button', { name: 'Undo correction' });
  const redo = screen.getByRole('button', { name: 'Redo correction' });
  await waitFor(() => expect(undo).toBeEnabled());
  await user.click(undo);
  await waitFor(() => expect(secondChoice).toHaveValue('automatic'));
  await waitFor(() => expect(redo).toBeEnabled());
  await user.click(redo);
  await waitFor(() => expect(secondChoice).toHaveValue('name:Marcus'));
  await waitFor(() => expect(undo).toBeEnabled());
  quotes = [firstAuto, { ...secondAuto, text: '“Later?”', end: 32 }];
  await user.click(undo);
  expect(await screen.findByRole('alert')).toHaveTextContent('That quote has changed.');
  expect(await screen.findByText('“Later?”')).toBeInTheDocument();
  expect(undo).toBeDisabled();
  expect(redo).toBeDisabled();
  expect(correctionBodies(calls)).toEqual([
    { quote: first, speaker: '', expectedSpeaker: null },
    { quote: first, speaker: null, expectedSpeaker: '' },
    { quote: second, speaker: 'Marcus', expectedSpeaker: null },
    { quote: second, speaker: null, expectedSpeaker: 'Marcus' },
    { quote: second, speaker: 'Marcus', expectedSpeaker: null },
    { quote: second, speaker: null, expectedSpeaker: 'Marcus' },
  ]);
});

it('auditions the saved segment plan and stops preview without advancing the reader', async () => {
  const props = reviewProps();
  const clip = '/api/audio/' + '0'.repeat(64);
  const audio = `/api/documents/${styledDoc.id}/segments`;
  const { calls } = mockApi({
    [`GET ${path}`]: {
      lines: [unassigned, detected, { ...detected, index: 4 }],
      total: 3,
      pageSize: 50,
    },
    [`GET ${audio}/2/audio`]: () => new Response('audio', { headers: { 'X-Audio-Url': clip } }),
    [`GET ${audio}/3/audio`]: () =>
      new Response('same audio', { headers: { 'X-Audio-Url': clip } }),
    [`GET ${audio}/4/audio`]: () =>
      json({ error: { message: 'Voice unavailable.', code: 'voice_unavailable' } }, 503),
  });
  renderWithApp(<CastReview {...props} />);
  const user = userEvent.setup();
  const first = await screen.findByRole('button', { name: 'Preview sentence 3' });
  await user.click(first);
  const stop = await screen.findByRole('button', { name: 'Stop preview' });
  const request = calls.find((call) => call.path === `${audio}/2/audio`);
  expect(request?.query.get('voice')).toBe('kokoro:af_heart');
  expect(request?.query.get('pace')).toBe('1.2');
  expect(props.onPreview).toHaveBeenCalledTimes(1);
  expect(props.onJump).not.toHaveBeenCalled();
  const element = vi
    .mocked(HTMLMediaElement.prototype.play)
    .mock.contexts.at(-1) as HTMLAudioElement;
  expect(element.getAttribute('src')).toBe(clip);
  const same = screen.getByRole('button', { name: 'Preview sentence 4' });
  await user.click(same);
  await waitFor(() => expect(first).toBeEnabled());
  expect(same).toBeDisabled();
  await user.click(stop);
  act(() => fireEvent(element, new Event('pause')));
  expect(same).toBeEnabled();
  await user.click(screen.getByRole('button', { name: 'Preview sentence 5' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Voice unavailable.');
});

it('cancels a pending preview when the reader closes Cast Review', async () => {
  let signal: AbortSignal | null | undefined;
  mockApi({
    [`GET ${path}`]: { lines: [unassigned], total: 1, pageSize: 50 },
    [`GET /api/documents/${styledDoc.id}/segments/2/audio`]: (_: URL, init: RequestInit) => {
      signal = init.signal;
      return new Promise((_, reject) =>
        signal?.addEventListener('abort', () => {
          reject(new DOMException('Canceled', 'AbortError'));
        }),
      );
    },
  });
  const view = renderWithApp(<CastReview {...reviewProps()} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Preview sentence 3' }));
  await waitFor(() => expect(signal?.aborted).toBe(false));
  view.unmount();
  expect(signal?.aborted).toBe(true);
});

it('closes the review dialog and moves the reader to the chosen section', async () => {
  openStyledReader(styles(), {
    [`GET ${path}`]: {
      lines: [{ ...unassigned, sectionIndex: 0, sectionTitle: 'Threshold' }],
      total: 1,
      pageSize: 50,
    },
  });
  const user = userEvent.setup();
  await openReview(user);
  await user.click(await screen.findByRole('button', { name: 'Show sentence 3 in reader' }));
  expect(screen.queryByRole('dialog', { name: 'Voices and effects' })).not.toBeInTheDocument();
});
