// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Check host storage controls and cleanup confirmations.
 * Scope: Exercise cache sizing, usage lists, export review, failure feedback and remote access limits.
 * Does NOT belong: Direct disk operations or server-side authorization.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import * as lan from '@/features/lan/LanIndicator';
import type { usePlayer } from '@/features/player/PlayerProvider';
import * as operationSounds from '@/lib/operationSounds';
import { documentDetail, json, mockApi, PlayerSpy, renderWithApp } from '@/test/render';
import { StorageSection } from './SystemSections';

const url = '/api/system/storage';
const mb = 1024 ** 2;
const overview = {
  dataDir: 'C:/ltts',
  freeBytes: 512 * mb,
  cacheLimitBytes: 1024 * mb,
  recommendedBytes: 2048 * mb,
  unreadable: 0,
  categories: [
    { category: 'audio', bytes: 512 * mb, count: 42 },
    { category: 'exports', bytes: 2048, count: 1 },
  ],
};
function setup(overrides: Record<string, unknown> = {}) {
  const { calls } = mockApi({ ['GET ' + url]: overview, ...overrides });
  const user = userEvent.setup();
  const { queryClient } = renderWithApp(<StorageSection />);
  return { user, calls, queryClient };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('reports sizes and active or locked clips after confirmed cache clearing', async () => {
  const { user, calls } = setup({
    'POST /api/system/cache/clear': {
      removedEntries: 42,
      recoveredBytes: 512 * mb,
      activeEntries: 1,
      failedEntries: 1,
    },
  });
  expect(await screen.findByText('Data folder: C:/ltts')).toBeVisible();
  expect(screen.getByRole('progressbar', { name: 'Audio cache usage' })).toHaveAttribute(
    'value',
    '50',
  );
  await user.click(screen.getByRole('button', { name: 'Clear audio cache' }));
  const confirm = await screen.findByRole('dialog', { name: 'Clear the audio cache?' });
  expect(calls.some((c) => c.method === 'POST')).toBe(false);
  await user.click(within(confirm).getByRole('button', { name: 'Clear cache' }));
  expect(await screen.findByText(/42 files removed/)).toHaveTextContent(
    /1 active item kept.*1 item could not be removed/,
  );
  expect(calls.filter((call) => call.path === url)).toHaveLength(2);
});

it.each([
  {
    failedEntries: 2,
    activeEntries: 0,
    removedEntries: 0,
    cue: 'failed',
    message: '2 items could not be removed',
  },
  {
    failedEntries: 0,
    activeEntries: 2,
    removedEntries: 0,
    cue: null,
    message: '2 active items kept',
  },
  {
    failedEntries: 0,
    activeEntries: 0,
    removedEntries: 2,
    cue: 'deleted',
    message: '2 files removed',
  },
])(
  'distinguishes cache removal outcomes (%#)',
  async ({ failedEntries, activeEntries, removedEntries, cue, message }) => {
    const announcement = vi.spyOn(operationSounds, 'announceOperation');
    const { user } = setup({
      'POST /api/system/cache/clear': {
        failedEntries,
        activeEntries,
        removedEntries,
        recoveredBytes: 0,
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Clear audio cache' }));
    const confirm = await screen.findByRole('dialog', { name: 'Clear the audio cache?' });
    await user.click(within(confirm).getByRole('button', { name: 'Clear cache' }));
    const result = await screen.findByText(/\d+ files removed/);
    expect(result).toHaveTextContent(message);
    expect(announcement.mock.calls).toEqual(cue ? [[cue]] : []);
  },
);

it('validates allocations, confirms a shrink and restores the recommendation', async () => {
  let limit = overview.cacheLimitBytes;
  const { user, calls } = setup({
    ['GET ' + url]: () => ({ ...overview, cacheLimitBytes: limit }),
    ['PUT ' + url + '/cache-limit']: (_url: URL, init: RequestInit) => {
      const size = (JSON.parse(String(init.body)) as { limitMb: number | null }).limitMb;
      limit = size === null ? overview.recommendedBytes : size * mb;
      return { removedEntries: 1, recoveredBytes: 128 * mb };
    },
  });
  await user.selectOptions(await screen.findByLabelText('Unit'), '1');
  const size = screen.getByLabelText('Maximum cache size');
  await user.clear(size);
  await user.type(size, '1');
  expect(screen.getByRole('button', { name: 'Apply limit' })).toBeDisabled();
  await user.clear(size);
  await user.type(size, '128');
  await user.click(screen.getByRole('button', { name: 'Apply limit' }));
  const confirm = await screen.findByRole('dialog', { name: 'Reduce the audio cache?' });
  await user.click(within(confirm).getByRole('button', { name: 'Apply limit' }));
  await waitFor(() => expect(limit).toBe(128 * mb));
  await user.click(screen.getByRole('button', { name: /Restore recommended/ }));
  await waitFor(() => expect(limit).toBe(overview.recommendedBytes));
  expect(calls.filter((c) => c.method === 'PUT').map((c) => JSON.parse(String(c.body)))).toEqual([
    { limitMb: 128 },
    { limitMb: null },
  ]);
});

it('requires review of the named completed export and shows deletion errors', async () => {
  const item = {
    id: 'a'.repeat(64),
    name: 'Chapter one.wav',
    bytes: 2048,
    touched: null,
    removable: true,
  };
  const { user, calls } = setup({
    ['GET ' + url + '/exports/items']: { items: [item], total: 1 },
    ['POST ' + url + '/cleanup']: json(
      { error: { code: 'changed', message: 'This export changed.' } },
      409,
    ),
  });
  await user.click(await screen.findByRole('button', { name: /Completed exports/ }));
  await user.selectOptions(await screen.findByLabelText('Sort items'), 'recent');
  await user.click(await screen.findByRole('button', { name: 'Remove Chapter one.wav' }));
  const confirm = await screen.findByRole('dialog', { name: 'Remove this file?' });
  expect(within(confirm).getByText(/Chapter one.wav/)).toBeVisible();
  await user.click(within(confirm).getByRole('button', { name: 'Remove file' }));
  expect(await screen.findByText('This export changed.')).toBeVisible();
  expect(
    calls
      .filter((c) => c.method === 'POST' && c.path === url + '/cleanup')
      .map((c) => JSON.parse(String(c.body))),
  ).toEqual([{ category: 'exports', itemId: item.id }]);
});

it('retries partial inventory, pages retained originals and keeps file removal off source records', async () => {
  const partial = {
    ...overview,
    unreadable: 1,
    categories: [
      { category: 'originals', count: 31, bytes: 900 },
      { category: 'audio', count: 0, bytes: 0 },
    ],
  };
  const retry = () => json({ error: { code: 'busy', message: 'Disk temporarily busy.' } }, 503);
  const row = {
    id: 'd'.repeat(32),
    name: 'Original sample',
    bytes: 20,
    touched: '2026-01-01T00:00:00Z',
    removable: false,
  };
  const pages = vi.fn((request: URL) =>
    request.searchParams.get('offset') === '30'
      ? { items: [{ ...row, name: 'Last sample' }], total: 31 }
      : { items: [row], total: 31 },
  );
  const { user } = setup({
    ['GET ' + url]: vi.fn().mockImplementationOnce(retry).mockReturnValue(partial),
    ['GET ' + url + '/originals/items']: vi
      .fn()
      .mockImplementationOnce(retry)
      .mockImplementation(pages),
    ['GET ' + url + '/audio/items']: { items: [], total: 0 },
  });
  await user.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(await screen.findByText(/Some files could not be measured/)).toBeVisible();
  await user.click(screen.getByRole('button', { name: /Original imported files/ }));
  await user.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('link', { name: 'Original sample' })).toHaveAttribute(
    'href',
    '/read/' + row.id,
  );
  expect(screen.queryByRole('button', { name: 'Remove Original sample' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await screen.findByRole('link', { name: 'Last sample' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Previous' }));
  expect(await screen.findByRole('link', { name: 'Original sample' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: /Original imported files/ }));
  expect(screen.queryByRole('link', { name: 'Original sample' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /^Audio cache/ }));
  expect(await screen.findByText('No items on this page.')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Refresh usage' }));
});

it('handles an empty cache overview, a cancelled removal and an in-progress cleanup', async () => {
  let complete!: (value: unknown) => void;
  const cleanup = new Promise((resolve) => {
    complete = resolve;
  });
  let emptied = false;
  const { user, calls } = setup({
    ['GET ' + url]: () => (emptied ? { ...overview, categories: [] } : overview),
    'POST /api/system/cache/clear': () => cleanup,
  });
  const clear = await screen.findByRole('button', { name: 'Clear audio cache' });
  await user.click(clear);
  await user.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }),
  );
  expect(calls.filter((call) => call.method === 'POST')).toHaveLength(0);
  await user.click(clear);
  await user.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Clear cache' }),
  );
  expect(await screen.findByText('Updating storage…')).toBeVisible();
  emptied = true;
  await act(async () => complete({}));
  expect(await screen.findByText(/0 files removed/)).toBeVisible();
});

it('keeps private inventory and backup requests off paired devices', async () => {
  vi.spyOn(lan, 'onThisComputer').mockReturnValue(false);
  const { calls } = setup();
  expect(await screen.findByText(/Inspect files and manage storage on the computer/)).toBeVisible();
  expect(calls.map((call) => call.path)).not.toEqual(expect.arrayContaining([url]));
  expect(calls.filter((call) => call.path.startsWith('/api/recovery'))).toEqual([]);
});

it('keeps upload history in Storage and removes individual managed copies', async () => {
  const media = [
    { id: 'a'.repeat(32), name: 'Forest bed', kind: 'music', sizeBytes: 900 },
    { id: 'b'.repeat(32), name: 'Bell', kind: 'effect', sizeBytes: 100 },
  ];
  const { user, calls } = setup({
    ['GET ' + url]: {
      ...overview,
      categories: [{ category: 'media', count: 2, bytes: 1000 }],
    },
    'GET /api/media': () => [...media],
    ['GET ' + url + '/audio-imports']: [
      { kind: 'music', action: 'replaced', sizeBytes: 900, occurredAt: '2026-01-01T00:00:00Z' },
      { kind: 'effect', action: 'imported', sizeBytes: 100, occurredAt: '2026-01-01T00:00:00Z' },
    ],
    'DELETE /api/media/': (request: URL) => {
      media.splice(
        media.findIndex((item) => request.pathname.endsWith(item.id)),
        1,
      );
      return new Response(null, { status: 204 });
    },
  });
  await user.click(await screen.findByRole('button', { name: /Imported music and sound effects/ }));
  expect(screen.getByRole('link', { name: 'Open Music & sound effects' })).toHaveAttribute(
    'href',
    '/settings#music-effects',
  );
  const log = within(screen.getByRole('region', { name: 'Audio import log' }));
  expect(await log.findByText('Music replaced')).toBeVisible();
  expect(log.getByText('Sound effect imported')).toBeVisible();
  for (const name of ['Forest bed', 'Bell']) {
    await user.click(await screen.findByRole('button', { name: `Remove ${name}` }));
    const confirmation = within(screen.getByRole('dialog', { name: 'Remove this audio import?' }));
    expect(confirmation.getByText(/document assignments will be removed/)).toHaveTextContent(name);
    await user.click(confirmation.getByRole('button', { name: 'Remove audio' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: `Remove ${name}` })).toBeNull(),
    );
  }
  expect(await screen.findByText('No imported audio in this library.')).toBeVisible();
  expect(log.getByText('Sound effect imported')).toBeVisible();
  expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(2);
});

it('opens Backup & recovery from Storage and deletes only a confirmed local ZIP', async () => {
  let backups = [
    { id: 'd'.repeat(32), scope: 'complete', size: 2034, createdAt: '2026-01-01T00:00:00Z' },
    { id: 'e'.repeat(32), scope: null, size: 10, createdAt: null },
  ];
  const { user, calls } = setup({
    ['GET ' + url]: () => ({
      ...overview,
      categories: [
        {
          category: 'backups',
          count: backups.length,
          bytes: backups.reduce((total, row) => total + row.size, 0),
        },
      ],
    }),
    'GET /api/recovery/archives': () => backups,
    'DELETE /api/recovery/archives/': (request: URL) => {
      backups = backups.filter((row) => !request.pathname.endsWith(row.id));
      return new Response(null, { status: 204 });
    },
  });
  await user.click(await screen.findByRole('button', { name: /Portable backup copies/ }));
  expect(screen.getByRole('link', { name: 'Open Backup & recovery' })).toHaveAttribute(
    'href',
    '/settings#backup-recovery',
  );
  await user.click(
    await screen.findByRole('button', { name: 'Delete Complete library · dddddddd' }),
  );
  const confirm = within(screen.getByRole('dialog', { name: 'Delete this portable backup?' }));
  await user.click(confirm.getByRole('button', { name: 'Delete backup' }));
  expect(await screen.findByText('Portable backup deleted.')).toBeVisible();
  expect(screen.getByText('Portable backup · eeeeeeee')).toBeVisible();
  expect(calls.filter((call) => call.method === 'DELETE').map((call) => call.path)).toEqual([
    '/api/recovery/archives/' + 'd'.repeat(32),
  ]);
  backups = []; // A different tab removed the remaining copy.
  await user.click(screen.getByRole('button', { name: 'Refresh usage' }));
  expect(await screen.findByText('No portable backup copies on this computer.')).toBeVisible();
});

it('shows loading, retry and empty states for managed copies and upload history', async () => {
  let finish!: (value: unknown) => void;
  const first = new Promise((resolve) => {
    finish = resolve;
  });
  const { user } = setup({
    ['GET ' + url]: {
      ...overview,
      categories: ['media', 'books', 'backups'].map((category) => ({
        category,
        count: 0,
        bytes: 0,
      })),
    },
    'GET /api/media': [],
    ['GET ' + url + '/books/items']: { items: [], total: 0 },
    ['GET ' + url + '/audio-imports']: vi.fn().mockReturnValueOnce(first).mockReturnValue([]),
    'GET /api/recovery/archives': [],
  });
  await user.click(await screen.findByRole('button', { name: /Imported music and sound effects/ }));
  expect(await screen.findByText('Loading the import log…')).toBeVisible();
  await act(async () => finish(json({ error: { code: 'busy', message: 'Try again.' } }, 503)));
  await user.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('No audio imports have been logged yet.')).toBeVisible();
  const backups = screen.getByRole('button', { name: /Portable backup copies/ });
  await user.click(backups);
  expect(await screen.findByText('No portable backup copies on this computer.')).toBeVisible();
  await user.click(backups);
  expect(screen.queryByText('No portable backup copies on this computer.')).toBeNull();
  await user.click(screen.getByRole('button', { name: /On-demand book downloads/ }));
  expect(screen.getByText(/Some installations come with these book files/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Remove book downloads' })).toBeNull();
});

it('confirms whole-document and download deletion separately from original-file retention', async () => {
  const id = 'd'.repeat(32);
  const { user, calls, queryClient } = setup({
    ['GET ' + url]: {
      ...overview,
      categories: [
        { category: 'originals', count: 1, bytes: 12 },
        { category: 'books', count: 1, bytes: 120 },
        { category: 'edits', count: 1, bytes: 20 },
      ],
    },
    ['GET ' + url + '/originals/items']: {
      items: [{ id, name: 'Paper', bytes: 12, touched: null, removable: false }],
      total: 1,
    },
    ['GET ' + url + '/edits/items']: {
      items: [{ id, name: 'Paper', bytes: 20, touched: null, removable: false }],
      total: 1,
    },
    ['GET ' + url + '/books/items']: { items: [], total: 0 },
    ['DELETE /api/documents/' + id]: new Response(null, { status: 204 }),
    'DELETE /api/library/works/downloads': {},
  });
  await user.click(await screen.findByRole('button', { name: /Edit history/ }));
  expect(await screen.findByRole('link', { name: 'Paper' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Delete Paper' })).toBeNull();
  await user.click(screen.getByRole('button', { name: /Original imported files/ }));
  await user.click(await screen.findByRole('button', { name: 'Delete Paper' }));
  const document = within(screen.getByRole('dialog', { name: 'Delete this document?' }));
  expect(document.getByText(/retained source, reading text and progress/)).toHaveTextContent(
    'Paper',
  );
  await user.click(document.getByRole('button', { name: 'Delete document' }));
  expect(await screen.findByText('Document deleted.')).toBeVisible();
  const catalogKeys = [
    ['library', 'works'],
    ['library', 'included-books'],
  ];
  for (const key of catalogKeys) queryClient.setQueryData(key, {});
  await user.click(screen.getByRole('button', { name: /On-demand book downloads/ }));
  await user.click(screen.getByRole('button', { name: 'Remove book downloads' }));
  const books = within(screen.getByRole('dialog', { name: 'Remove included book downloads?' }));
  await user.click(books.getByRole('button', { name: 'Remove downloads' }));
  expect(await screen.findByText('Included book downloads removed.')).toBeVisible();
  for (const key of catalogKeys) expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  expect(calls.filter((call) => call.method === 'DELETE').map((call) => call.path)).toEqual([
    '/api/documents/' + id,
    '/api/library/works/downloads',
  ]);
});

it('reports reading text and installation files separately and unloads a book removed from Storage', async () => {
  const book = documentDetail({ title: 'Alice', bundledWorkId: 'alice' });
  const { calls } = mockApi({
    ['GET ' + url]: {
      ...overview,
      categories: [
        { category: 'originals', count: 1, bytes: 1024 },
        { category: 'reading_text', count: 1, bytes: 8192 },
        { category: 'books', count: 1, bytes: 1024 },
      ],
    },
    ['GET ' + url + '/originals/items']: {
      items: [
        {
          id: book.id,
          name: book.title,
          bytes: 1024,
          touched: null,
          removable: false,
          bundledWorkId: 'alice',
        },
      ],
      total: 1,
    },
    ['GET ' + url + '/reading_text/items']: {
      items: [{ id: book.id, name: book.title, bytes: 8192, touched: null, removable: false }],
      total: 1,
    },
    'GET /api/library/works/settings': { bundledCount: 1, bundledBytes: 4096 },
    [`GET /api/documents/${book.id}/sections/`]: { sectionIndex: 0, segments: [] },
    [`DELETE /api/documents/${book.id}`]: new Response(null, { status: 204 }),
  });
  const latest: { player: ReturnType<typeof usePlayer> | null } = { player: null };
  renderWithApp(
    <>
      <StorageSection />
      <PlayerSpy onPlayer={(player) => (latest.player = player)} />
    </>,
  );
  const user = userEvent.setup();
  expect(await screen.findByText(/1 installation EPUB · 4.0 KB outside/)).toBeVisible();
  const text = screen.getByRole('button', { name: /Extracted reading text/ });
  expect(text).toHaveTextContent('8.0 KB');
  await user.click(text);
  expect(await screen.findByRole('link', { name: book.title })).toHaveAttribute(
    'href',
    `/read/${book.id}`,
  );
  await act(() =>
    latest.player?.controller.load({ ...book, sections: [], skipped: new Set() }, 0, false),
  );
  await user.click(screen.getByRole('button', { name: /Original imported files/ }));
  await user.click(await screen.findByRole('button', { name: 'Remove Alice from library' }));
  const dialog = within(
    screen.getByRole('dialog', { name: 'Remove this book from your library?' }),
  );
  expect(dialog.getByText(/library database can reuse deleted space/)).toHaveTextContent(
    'cached download',
  );
  await user.click(dialog.getByRole('button', { name: 'Remove from library' }));
  expect(await screen.findByText('Book removed from your library.')).toBeVisible();
  expect(calls.find(({ method }) => method === 'DELETE')?.query.get('removeDownload')).toBe('true');
  expect(latest.player?.controller.getState().document).toBeNull();
});
