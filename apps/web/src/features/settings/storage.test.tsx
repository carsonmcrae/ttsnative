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
import { json, mockApi, renderWithApp } from '@/test/render';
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
  renderWithApp(<StorageSection />);
  return { user, calls };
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
  expect(calls.filter((c) => c.method === 'POST').map((c) => JSON.parse(String(c.body)))).toEqual([
    { category: 'exports', itemId: item.id },
  ]);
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
