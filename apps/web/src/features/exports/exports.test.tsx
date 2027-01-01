// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Tests for the Exports page.
 * Scope: Stopped exports (interrupted when the app closed, or paused) listed first with what they
 *   saved and Resume; refreshing while one runs; waiting exports in line with their place; why a
 *   new export can't start (a full queue, a nearly full disk) and why a resume was refused; the
 *   note when a voice job slows exports and the reminder for exports left for weeks; the empty
 *   state; cancelling after a confirmation; deleting a finished file; and when "Send to
 *   Audiobookshelf" is offered (set up, and one M4B, MP3 or WAV file) and what it reports.
 * Does NOT belong: The export dialog (features/reader/export.test.tsx).
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ExportQueue, exportKeys } from '@/api/exportQueries';
import { keys } from '@/api/queries';
import type { ExportOut, JobOut, ShelfSettings } from '@/api/types';
import { json, mockApi, renderWithApp } from '@/test/render';
import ExportsPage from './ExportsPage';
import { exportResult, matchesExport, RESUMABLE } from './exportText';

afterEach(() => vi.unstubAllGlobals());

const [A, B, C, D] = ['a', 'b', 'c', 'd'].map((letter) => letter.repeat(32)) as [string, string, string, string]; // prettier-ignore

const job = (overrides: Partial<JobOut>): JobOut => ({
  id: A, kind: 'export', status: 'succeeded', progress: 1, message: 'Done', payload: {}, result: null,
  errorCode: null, createdAt: '2026-10-20T10:00:00+00:00', updatedAt: '', ...overrides,
}); // prettier-ignore

const item = (overrides: Partial<ExportOut> & { job: JobOut }): ExportOut => ({
  title: 'The Lighthouse', format: 'm4b', sentences: 400, savedSentences: 0, workingBytes: 0, queuePosition: null,
  stale: false, ...overrides,
}); // prettier-ignore

const queue = (overrides: Partial<ExportQueue>): ExportQueue => ({
  running: 1, waiting: 0, maxRunning: 1, maxWaiting: 4, freeBytes: 5e10, reserveBytes: 500 * 1024 ** 2,
  voiceJobRunning: false, blocked: null, ...overrides,
}); // prettier-ignore

const finished = (id: string, filename: string, title: string): ExportOut =>
  item({ job: job({ id, result: { filename, sizeBytes: 3e7, durationS: 3600 } }), title, workingBytes: 3e7 }); // prettier-ignore

const notSetUp: ShelfSettings = { configured: false, hasKey: false };
const lists = (calls: { method: string; path: string }[]) =>
  calls.filter((call) => call.method === 'GET' && call.path === '/api/exports').length;

const LIST = 'GET /api/exports';
const HISTORY = 'GET /api/exports/history';

function historyPage(rows: readonly ExportOut[], url: URL) {
  const q = (url.searchParams.get('q') ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const stopped = rows.filter(({ job }) => RESUMABLE.has(job.status));
  const earlier = rows.filter(({ job }) => job.status === 'succeeded' || job.status === 'canceled');
  const filtered = [...stopped, ...earlier].filter((row) => matchesExport(row, q));
  const offset = Number(url.searchParams.get('offset'));
  return {
    items: filtered.slice(offset, offset + Number(url.searchParams.get('limit'))),
    total: filtered.length,
  };
}

function mockExports(overrides: Record<string, unknown>) {
  const source = overrides[LIST];
  return mockApi({
    [HISTORY]: (url: URL) => {
      const rows: unknown = typeof source === 'function' ? source() : source;
      return historyPage(Array.isArray(rows) ? (rows as ExportOut[]) : [], url);
    },
    ...overrides,
  });
}

describe('Exports page', () => {
  it('pages all history while the live queue stays visible and searches title, file name, format, and status', async () => {
    const running = item({ title: 'Current export', job: job({ status: 'running' }) });
    const oldest = {
      ...finished('f'.repeat(32), 'nightfall.wav', 'Alpine Stories'),
      format: 'wav',
    } as const;
    let history = [
      ...Array.from({ length: 22 }, (_, index) =>
        item({
          job: job({ id: (index + 1).toString(16).padStart(32, '0') }),
          title: 'Archive volume ' + (index + 1),
        }),
      ),
      oldest,
    ] satisfies ExportOut[];
    const { calls } = mockExports({
      [LIST]: [running],
      [HISTORY]: (url: URL) => historyPage(history, url),
    });
    const { queryClient } = renderWithApp(<ExportsPage />);
    const user = userEvent.setup();
    const search = await screen.findByRole('searchbox', { name: 'Search exports' });
    const navigation = await screen.findByRole('navigation', { name: 'Export history pages' });
    const previous = within(navigation).getByRole('button', { name: 'Previous page' });
    const next = within(navigation).getByRole('button', { name: 'Next page' });
    expect(previous).toBeDisabled();
    expect(within(navigation).getByRole('status')).toHaveTextContent('Page 1 of 3');
    expect(screen.queryByRole('article', { name: 'Alpine Stories' })).not.toBeInTheDocument();

    await user.click(next);
    expect(await screen.findByRole('article', { name: 'Archive volume 11' })).toBeInTheDocument();
    await user.click(previous);
    expect(await screen.findByRole('article', { name: 'Archive volume 1' })).toBeInTheDocument();
    await user.click(next);
    await user.click(next);
    const oldCard = await screen.findByRole('article', { name: 'Alpine Stories' });
    expect(next).toBeDisabled();
    expect(screen.getByRole('article', { name: 'Current export' })).toBeInTheDocument();
    expect(oldCard).toHaveTextContent('nightfall.wav');

    await user.type(search, 'ALPINE NIGHTFALL WAV READY');
    expect(await screen.findByRole('article', { name: 'Alpine Stories' })).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Current export' })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('navigation', { name: 'Export history pages' })).toBeNull(),
    );
    await user.clear(search);
    expect(await screen.findByRole('article', { name: 'Archive volume 1' })).toBeInTheDocument();
    await user.type(search, 'unrelated terms');
    expect(await screen.findByRole('heading', { name: 'No matching exports' })).toBeInTheDocument();
    await user.clear(search);
    await screen.findByRole('article', { name: 'Archive volume 1' });

    await user.click(screen.getByRole('button', { name: 'Next page' }));
    await user.click(screen.getByRole('button', { name: 'Next page' }));
    await screen.findByRole('article', { name: 'Alpine Stories' });
    history = history.slice(0, 20);
    await act(() => queryClient.invalidateQueries({ queryKey: exportKeys.all }));
    expect(await screen.findByRole('article', { name: 'Archive volume 11' })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('navigation', { name: 'Export history pages' })).toHaveTextContent(
        'Page 2 of 2',
      ),
    );
    expect(calls.some(({ path }) => path.startsWith('/api/exports/history'))).toBe(true);
  });

  it('moves a finished live job into history when polling observes completion', async () => {
    let completed = false;
    const live = item({ title: 'Morning Notes', job: job({ status: 'running', progress: 0.2 }) });
    const done = finished(A, 'morning.m4b', live.title);
    mockExports({
      [LIST]: () => [completed ? done : live],
      [HISTORY]: (url: URL) => historyPage(completed ? [done] : [], url),
      'GET /api/integrations/audiobookshelf': notSetUp,
    });
    renderWithApp(<ExportsPage />);
    expect(await screen.findByRole('region', { name: 'In progress' })).toHaveTextContent(
      live.title,
    );
    completed = true;
    const history = await screen.findByRole('region', { name: 'Earlier' }, { timeout: 3500 });
    expect(within(history).getByRole('link', { name: 'Download' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'In progress' })).toBeNull();
  });

  it('offers Resume exactly on paused, interrupted, and failed exports', async () => {
    const statuses = [
      'paused',
      'interrupted',
      'failed',
      'queued',
      'running',
      'succeeded',
      'canceled',
    ] as const;
    mockExports({
      [LIST]: statuses.map((status, index) =>
        item({
          title: 'State ' + status,
          job: job({
            status,
            id: String(index).repeat(32),
            errorCode: status === 'failed' ? 'ffmpeg_missing' : null,
          }),
        }),
      ),
    });
    renderWithApp(<ExportsPage />);
    const recoverable = await screen.findByRole('region', { name: 'Ready to resume' });
    expect(recoverable).toHaveTextContent(
      'Continue a paused, interrupted, or failed export from the sentences already saved.',
    );
    for (const status of statuses) {
      const card = screen.getByRole('article', { name: 'State ' + status });
      expect(Boolean(within(card).queryByRole('button', { name: 'Resume' }))).toBe(
        ['paused', 'interrupted', 'failed'].includes(status),
      );
    }
    expect(
      within(recoverable).getByText(/install ffmpeg, restart TTSNative and press Resume/),
    ).toBeInTheDocument();
  });

  it('lists an interrupted export first with Resume and refreshes while one runs', async () => {
    let interrupted = job({ status: 'interrupted', progress: 0.3, message: 'Stopped when the app shut down.' }); // prettier-ignore
    const running = job({ id: B, status: 'running', progress: 0.2, message: 'Generated 10 of 50 sentences' }); // prettier-ignore
    const { calls } = mockExports({
      'GET /api/exports': () => [
        item({ job: running, title: 'Second book', format: 'mp3', sentences: 50, savedSentences: 10, workingBytes: 2048 }), // prettier-ignore
        item({ job: interrupted, savedSentences: 120, workingBytes: 5_000_000 }),
      ],
      'POST /api/exports/': () => (interrupted = { ...interrupted, status: 'queued', message: 'Waiting to start…' }), // prettier-ignore
    });
    renderWithApp(<ExportsPage />);
    const user = userEvent.setup();
    const ready = await screen.findByRole('region', { name: 'Ready to resume' });
    const card = within(ready).getByRole('article', { name: 'The Lighthouse' });
    expect(card).toHaveTextContent('Interrupted');
    expect(card).toHaveTextContent('Export interrupted');
    expect(card).toHaveTextContent('120 of 400 sentences saved.');
    expect(card).toHaveTextContent('M4B audiobook');
    expect(card).toHaveTextContent('4.8 MB on disk');
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(['Ready to resume', 'In progress']);
    const progress = within(screen.getByRole('region', { name: 'In progress' })).getByRole('article', { name: 'Second book' }); // prettier-ignore
    expect(progress).toHaveTextContent('10 of 50 sentences saved');
    expect(within(progress).getByRole('progressbar', { name: 'Export progress' })).toBeInTheDocument(); // prettier-ignore
    expect(within(progress).getByText('Generated 10 of 50 sentences')).toHaveAttribute('aria-live', 'polite'); // prettier-ignore
    await waitFor(() => expect(lists(calls)).toBeGreaterThan(1), { timeout: 3500 });
    await user.click(within(card).getByRole('button', { name: 'Resume' }));
    const nowRunning = await screen.findByRole('region', { name: 'In progress' });
    await waitFor(() =>
      expect(
        within(nowRunning).getByRole('article', { name: 'The Lighthouse' }),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByRole('region', { name: 'Ready to resume' })).not.toBeInTheDocument();
    expect(calls.some((call) => call.path === `/api/exports/${A}/resume`)).toBe(true);
  });

  it('lists waiting exports in line after the one being made, and says the queue is full', async () => {
    const making = job({ id: B, status: 'running', progress: 0.5, message: 'Generated 4 of 8 sentences' }); // prettier-ignore
    const next = job({ id: C, status: 'queued', progress: 0, message: 'Waiting its turn (1 export ahead)…' }); // prettier-ignore
    const after = job({ id: D, status: 'queued', progress: 0, message: 'Waiting its turn (2 exports ahead)…' }); // prettier-ignore
    mockExports({
      'GET /api/exports': [
        item({ job: after, title: 'Third book', queuePosition: 2 }),
        item({ job: next, title: 'Second book', queuePosition: 1 }),
        item({ job: making, title: 'First book', savedSentences: 4, sentences: 8 }),
      ],
      'GET /api/exports/queue': queue({
        waiting: 4,
        blocked: 'queue_full',
        timing: {
          jobId: B,
          elapsedS: 3723,
          chapter: 4,
          chapterRemainingS: 45,
          queueRemainingS: 5400,
        },
      }),
    });
    renderWithApp(<ExportsPage />);
    expect(await screen.findByText('The export queue is full')).toBeInTheDocument();
    expect(screen.getByText(/1 export running and 4 waiting/)).toBeInTheDocument();
    const region = screen.getByRole('region', { name: 'In progress' });
    const cards = within(region).getAllByRole('article');
    expect(cards.map((card) => card.getAttribute('aria-label'))).toEqual(['First book', 'Second book', 'Third book']); // prettier-ignore
    expect(cards[0]).toHaveTextContent('Exporting');
    expect(cards[0]).toHaveTextContent('Elapsed this run1:02:03');
    expect(cards[0]).toHaveTextContent('Chapter 4 remainingUnder a minute');
    expect(cards[0]).toHaveTextContent('Whole queue remainingAbout 1 h 30 min');
    expect(screen.getAllByText('Whole queue remaining')).toHaveLength(1);
    expect(cards[1]).toHaveTextContent('Waiting');
    expect(cards[1]).toHaveTextContent('Next in line');
    expect(cards[2]).toHaveTextContent('2nd in line');
    expect(within(cards[2]!).getByText('Waiting its turn (2 exports ahead)…')).toHaveAttribute('aria-live', 'polite'); // prettier-ignore
  });

  it('ignores stale queue timing and stops estimating during assembly', async () => {
    const timing = {
      jobId: B,
      elapsedS: 42,
      chapter: 1,
      chapterRemainingS: null,
      queueRemainingS: null,
    };
    mockExports({
      [LIST]: [item({ job: job({ status: 'running' }) })],
      'GET /api/exports/queue': queue({ timing }),
    });
    const { queryClient } = renderWithApp(<ExportsPage />);
    await screen.findByRole('article', { name: 'The Lighthouse' });
    await waitFor(() =>
      expect(queryClient.getQueryData(exportKeys.queue)).toEqual(queue({ timing })),
    );
    expect(screen.queryByText('Elapsed this run')).toBeNull();
    const update = (chapter: number | null) =>
      queryClient.setQueryData(
        exportKeys.queue,
        queue({ timing: { ...timing, jobId: A, chapter } }),
      );
    update(1);
    expect(await screen.findAllByText('Estimating…')).toHaveLength(2);
    update(null);
    await waitFor(() => expect(screen.queryByText('Whole queue remaining')).toBeNull());
    expect(screen.getByText('0:42')).toBeVisible();
    expect(screen.queryByText('Chapter 1 remaining')).toBeNull();
  });

  it('says when the disk is nearly full, when a voice job slows exports, and which were left for weeks', async () => {
    const left = job({ status: 'paused', progress: 0.4, message: 'Paused', updatedAt: '2026-09-01T10:00:00+00:00' }); // prettier-ignore
    const making = job({ id: B, status: 'running', progress: 0.2, message: 'Generated 2 of 8 sentences' }); // prettier-ignore
    mockExports({
      'GET /api/exports': [
        item({ job: making, title: 'Second book' }),
        item({ job: left, stale: true, savedSentences: 120, workingBytes: 1.5e9 }),
      ],
      'GET /api/exports/queue': queue({ blocked: 'low_disk', freeBytes: 300 * 1024 ** 2, voiceJobRunning: true }), // prettier-ignore
      'POST /api/exports/': new Response(JSON.stringify({ error: { code: 'insufficient_disk_space', message: 'Not enough free disk space for this export.' } }), { status: 507, headers: { 'Content-Type': 'application/json' } }), // prettier-ignore
    });
    renderWithApp(<ExportsPage />);
    const user = userEvent.setup();
    expect(await screen.findByText('Low disk space')).toBeInTheDocument();
    expect(screen.getByText(/Only 300 MB is free on this computer, and TTSNative keeps 500 MB free/)).toBeInTheDocument(); // prettier-ignore
    expect(screen.getByRole('region', { name: 'In progress' })).toHaveTextContent('Voice Studio or Voice Designer is running a job'); // prettier-ignore
    const card = screen.getByRole('article', { name: 'The Lighthouse' });
    expect(card).toHaveTextContent('Not resumed since');
    expect(card).toHaveTextContent('Its saved sentences take 1.4 GB on this computer');
    await user.click(within(card).getByRole('button', { name: 'Resume' }));
    expect(await within(card).findByRole('alert')).toHaveTextContent('Not enough free disk space for this export.'); // prettier-ignore
  });

  it('explains how to make an export when there are none', async () => {
    mockExports({ 'GET /api/exports': [] });
    renderWithApp(<ExportsPage />);
    const firstExport = within(await screen.findByRole('region', { name: 'No audio exports yet' }));
    expect(firstExport.getByText(/choose Export audio in the player/)).toBeVisible();
    expect(firstExport.getByText('Read-along EPUB')).toBeVisible();
    expect(firstExport.getByRole('link', { name: 'Go to your library' })).toHaveAttribute('href', '/library'); // prettier-ignore
    expect(firstExport.getByRole('link', { name: 'Export guide' })).toHaveAttribute(
      'href',
      '/help/audiobook-exports',
    );
  });

  it('explains when the list cannot be loaded', async () => {
    mockExports({ 'GET /api/exports': json({ error: { code: 'io_error', message: 'The exports folder cannot be read.' } }, 500) }); // prettier-ignore
    renderWithApp(<ExportsPage />);
    expect(await screen.findByText('The exports folder cannot be read.')).toBeInTheDocument();
  });

  it('names an export without a title and counts its saved sentences before the total is known', async () => {
    const waiting = job({ id: B, status: 'queued', progress: 0, message: 'Waiting its turn (2 exports ahead)…' }); // prettier-ignore
    mockExports({
      'GET /api/exports': [item({ job: waiting, title: '', sentences: 0, queuePosition: 3 })],
    });
    renderWithApp(<ExportsPage />);
    const card = await screen.findByRole('article', { name: 'Untitled export' });
    expect(within(card).getByRole('heading', { level: 3 })).toHaveTextContent('Untitled export');
    expect(card).toHaveTextContent('3rd in line');
    expect(card).toHaveTextContent('0 sentences saved');
  });

  it("reads a finished export's result only when it names the file", () => {
    expect(exportResult(job({ result: { sizeBytes: 3e7, durationS: 3600 } }))).toBeNull();
    expect(exportResult(job({ result: null }))).toBeNull();
  });

  it('cancels a paused export only after confirming its saved sentences are discarded', async () => {
    let paused = job({ status: 'paused', progress: 0.4, message: 'Paused' });
    const { calls } = mockExports({
      'GET /api/exports': () => [item({ job: paused, sentences: 8, savedSentences: paused.status === 'paused' ? 3 : 0, workingBytes: 4096 })], // prettier-ignore
      'POST /api/exports/': () => (paused = { ...paused, status: 'canceled', message: 'Canceled' }),
    });
    renderWithApp(<ExportsPage />);
    const user = userEvent.setup();
    const card = await screen.findByRole('article', { name: 'The Lighthouse' });
    expect(card).toHaveTextContent('Export paused');
    expect(card).toHaveTextContent('3 of 8 sentences saved.');
    await user.click(within(card).getByRole('button', { name: 'Cancel export' }));
    const confirm = await screen.findByRole('dialog', { name: 'Cancel this export?' });
    expect(confirm).toHaveTextContent("This discards 3 saved sentences. This can't be undone.");
    await user.click(within(confirm).getByRole('button', { name: 'Cancel export' }));
    const earlier = await screen.findByRole('region', { name: 'Earlier' });
    expect(await within(earlier).findByText('Export canceled')).toBeInTheDocument();
    expect(calls.some((call) => call.path === `/api/exports/${A}/cancel`)).toBe(true);
  });

  it('deletes a finished file after confirmation', async () => {
    let bytes = 3e7;
    const { calls } = mockExports({
      'GET /api/exports': () => [{ ...finished(A, 'Book.m4b', 'Book'), workingBytes: bytes }],
      'GET /api/integrations/audiobookshelf': notSetUp,
      'DELETE /api/exports/': () => {
        bytes = 0;
        return new Response(null, { status: 204 });
      },
    });
    renderWithApp(<ExportsPage />);
    const user = userEvent.setup();
    const card = await screen.findByRole('article', { name: 'Book' });
    expect(within(card).getByRole('link', { name: /Download/ })).toHaveAttribute('href', `/api/exports/${A}/download`); // prettier-ignore
    expect(card).toHaveTextContent('Book.m4b · 29 MB · 1 h');
    await user.click(within(card).getByRole('button', { name: 'Delete file' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete the exported file?' });
    await user.click(within(confirm).getByRole('button', { name: 'Delete file' }));
    expect(await within(card).findByText('File deleted')).toBeInTheDocument();
    expect(within(card).queryByRole('link', { name: /Download/ })).not.toBeInTheDocument();
    expect(calls.some((call) => call.method === 'DELETE' && call.path === `/api/exports/${A}`)).toBe(true); // prettier-ignore
  });
});

describe('Send to Audiobookshelf', () => {
  const exportsList = [
    finished(A, 'Book.m4b', 'Book'),
    finished(B, 'Book (MP3 chapters).zip', 'Zipped book'),
    finished(C, 'Book (read-along).epub', 'Read-along book'),
  ];

  it('is offered for one audio file when Audiobookshelf is set up, and reports the upload', async () => {
    const upload = job({ id: D, kind: 'audiobookshelf', status: 'queued', message: 'Waiting to start…' }); // prettier-ignore
    const { calls } = mockExports({
      'GET /api/exports': exportsList,
      'GET /api/integrations/audiobookshelf': { configured: true, url: 'http://shelf.local', libraryId: 'lib', folderId: 'fold', hasKey: true }, // prettier-ignore
      'POST /api/exports/': upload,
      'GET /api/jobs/': { ...upload, status: 'succeeded', message: 'Done' },
    });
    renderWithApp(<ExportsPage />);
    const user = userEvent.setup();
    const book = await screen.findByRole('article', { name: 'Book' });
    const send = await within(book).findByRole('button', { name: 'Send to Audiobookshelf' });
    expect(screen.getAllByRole('button', { name: 'Send to Audiobookshelf' })).toHaveLength(1);
    await user.click(send);
    expect(await within(book).findByText('Sent to Audiobookshelf.')).toBeInTheDocument();
    expect(within(book).queryByRole('button', { name: 'Send to Audiobookshelf' })).not.toBeInTheDocument(); // prettier-ignore
    expect(calls.some((call) => call.method === 'POST' && call.path === `/api/exports/${A}/audiobookshelf`)).toBe(true); // prettier-ignore
  });

  it.each([
    ['not set up', notSetUp],
    ['missing a folder', { configured: true, url: 'http://shelf.local', libraryId: 'lib', folderId: null, hasKey: true }], // prettier-ignore
    ['missing a key', { configured: true, url: 'http://shelf.local', libraryId: 'lib', folderId: 'fold', hasKey: false }], // prettier-ignore
  ])('is hidden when Audiobookshelf is %s', async (_name, settings) => {
    mockExports({
      'GET /api/exports': exportsList,
      'GET /api/integrations/audiobookshelf': settings,
    });
    const { queryClient } = renderWithApp(<ExportsPage />);
    expect(await screen.findAllByRole('link', { name: /Download/ })).toHaveLength(3);
    await waitFor(() =>
      expect(queryClient.getQueryState(exportKeys.shelf)?.status).toBe('success'),
    );
    expect(
      screen.queryByRole('button', { name: 'Send to Audiobookshelf' }),
    ).not.toBeInTheDocument();
  });

  it('says why an upload failed, and offers to send again once a canceled one is over', async () => {
    const upload = (id: string, status: JobOut['status'], message: string) =>
      job({ id, kind: 'audiobookshelf', status, message });
    const outcomes: Record<string, JobOut> = {
      [C]: upload(C, 'failed', 'Audiobookshelf refused the file.'),
      [D]: upload(D, 'canceled', 'Canceled'),
    };
    const started = [C, D];
    mockExports({
      'GET /api/exports': [exportsList[0]],
      'GET /api/integrations/audiobookshelf': { configured: true, url: 'http://shelf.local', libraryId: 'lib', folderId: 'fold', hasKey: true }, // prettier-ignore
      'POST /api/exports/': () => upload(started.shift() ?? '', 'queued', 'Waiting to start…'),
      'GET /api/jobs/': (url: URL) => outcomes[url.pathname.split('/').pop() ?? ''],
    });
    const { queryClient } = renderWithApp(<ExportsPage />);
    const user = userEvent.setup();
    const send = await screen.findByRole('button', { name: 'Send to Audiobookshelf' });
    await user.click(send);
    const problem = await screen.findByText('Audiobookshelf refused the file.');
    expect(problem).toHaveClass('text-danger');
    expect(send).toBeEnabled();
    await user.click(send); // the next upload is canceled before it starts: nothing to report
    await waitFor(() => expect(queryClient.getQueryData(keys.job(D))).toMatchObject({ status: 'canceled' })); // prettier-ignore
    expect(problem).toHaveTextContent('');
    expect(send).toBeEnabled();
  });

  it('explains why an upload could not start', async () => {
    mockExports({
      'GET /api/exports': [exportsList[0]],
      'GET /api/integrations/audiobookshelf': { configured: true, url: 'http://shelf.local', libraryId: 'lib', folderId: 'fold', hasKey: true }, // prettier-ignore
      'POST /api/exports/': new Response(JSON.stringify({ error: { code: 'audiobookshelf_error', message: "Couldn't reach Audiobookshelf." } }), { status: 502, headers: { 'Content-Type': 'application/json' } }), // prettier-ignore
    });
    renderWithApp(<ExportsPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Send to Audiobookshelf' }));
    expect(await screen.findByText("Couldn't reach Audiobookshelf.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send to Audiobookshelf' })).toBeEnabled();
  });
});
