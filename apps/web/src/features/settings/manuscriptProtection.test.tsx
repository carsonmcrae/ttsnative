// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the host manuscript protection controls and editor status.
 * Scope: Folder preferences, manual backups, recovery confirmation and freshness.
 * Does NOT belong: Archive fidelity or server authorization.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import {
  protectionKey,
  type ManuscriptSnapshot,
  type Protection,
} from '@/api/manuscriptProtection';
import * as lan from '@/features/lan/LanIndicator';
import { ManuscriptProtectionStatus } from '@/features/manuscripts/ManuscriptProtectionStatus';
import { json, mockApi, renderWithApp } from '@/test/render';
import { ManuscriptProtection } from './ManuscriptProtection';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const root = '/api/recovery/manuscripts';
const fixture: Protection = {
  enabled: true,
  canChooseDirectory: true,
  directory: 'D:/Test backups',
  error: null,
  manuscripts: [
    {
      id: 'book-id',
      title: 'The Distant Bell',
      revision: 3,
      backupRevision: 2,
      lastSuccessfulAt: '2026-12-01T12:00:00Z',
      state: 'pending',
    },
  ],
};
const snapshot: ManuscriptSnapshot = {
  bytes: 1_024,
  id: 'test-snapshot',
  manuscriptId: 'book-id',
  title: 'The Distant Bell',
  author: 'Fixture Author',
  revision: 2,
  savedAt: '2026-12-01T11:59:00Z',
  backedUpAt: '2026-12-01T12:00:00Z',
  chapterCount: 2,
  wordCount: 150,
  compatible: true,
  manual: true,
};

it('updates destination and automatic protection and can request manual backup while disabled', async () => {
  const user = userEvent.setup();
  let data = fixture;
  const { calls } = mockApi({
    ['GET ' + root]: () => data,
    ['PUT ' + root]: (_url: URL, request: RequestInit) => {
      const input = JSON.parse(String(request.body)) as {
        enabled: boolean;
        directory?: string | null;
      };
      data = {
        ...data,
        enabled: input.enabled,
        directory:
          input.directory === null ? fixture.directory : (input.directory ?? data.directory),
      };
      return data;
    },
    ['POST ' + root + '/open']: new Response(null, { status: 204 }),
    ['POST ' + root + '/backup']: () => ({
      ...data,
      manuscripts: [{ ...fixture.manuscripts[0], backupRevision: 3, state: 'current' }],
    }),
  });
  renderWithApp(<ManuscriptProtection />);
  const auto = await screen.findByRole('checkbox', {
    name: 'Back up saved manuscripts automatically',
  });
  expect(auto).toBeChecked();
  const directory = screen.getByRole('textbox', { name: 'Manuscript backup folder' });
  await user.clear(directory);
  await user.type(directory, 'E:/Other drive');
  await user.click(screen.getByRole('button', { name: 'Save backup folder' }));
  await screen.findByText('Backup settings saved.');
  expect(directory).toHaveValue('E:/Other drive');
  await user.click(screen.getByRole('button', { name: 'Use default folder' }));
  await screen.findByText('Backup settings saved.');
  expect(directory).toHaveValue(fixture.directory);
  await user.click(screen.getByRole('button', { name: 'Open backup folder' }));
  await user.click(auto);
  await screen.findByText('Backup settings saved.');
  expect(auto).not.toBeChecked();
  await user.click(screen.getByRole('button', { name: 'Back up manuscripts now' }));
  await screen.findByText(/Manual backup finished/);
  expect(screen.getByText(/External backup current/)).toBeVisible();
  await user.click(auto);
  await screen.findByText('Backup settings saved.');
  expect(auto).toBeChecked();
  expect(calls.some(({ path, method }) => path === root + '/open' && method === 'POST')).toBe(true);
});

it('fills a native folder choice for review and keeps the typed destination on cancel', async () => {
  const user = userEvent.setup();
  let chosen: string | null = 'E:/Manuscript archives';
  let unavailable = false;
  const { calls } = mockApi({
    ['GET ' + root]: fixture,
    ['POST ' + root + '/choose-directory']: () =>
      unavailable
        ? json(
            { error: { code: 'unavailable', message: 'Windows could not open the picker.' } },
            409,
          )
        : { directory: chosen },
  });
  renderWithApp(<ManuscriptProtection />);
  const choose = await screen.findByRole('button', { name: 'Choose folder' });
  const field = screen.getByRole('textbox', { name: 'Manuscript backup folder' });
  await user.click(choose);
  await waitFor(() => expect(field).toHaveValue(chosen));
  chosen = null;
  await user.click(choose);
  await waitFor(() => expect(choose).toBeEnabled());
  expect(field).toHaveValue('E:/Manuscript archives');
  unavailable = true;
  await user.click(choose);
  expect(await screen.findByText('Windows could not open the picker.')).toBeVisible();
  expect(calls.some(({ method }) => method === 'PUT')).toBe(false);
});

it('shows recoverable and incompatible snapshots and opens the verified recovered draft', async () => {
  const user = userEvent.setup();
  mockApi({
    ['GET ' + root]: fixture,
    ['GET ' + root + '/snapshots']: [
      { ...snapshot, id: 'damaged', compatible: false, bytes: null },
      snapshot,
    ],
    ['POST ' + root + '/snapshots/' + snapshot.id + '/restore']: {
      id: 'restored-id',
      title: 'The Distant Bell (recovered)',
    },
  });
  renderWithApp(<ManuscriptProtection />);
  await user.click(await screen.findByRole('button', { name: 'Show folder backups' }));
  const damaged = await screen.findByText('Damaged backup or unsupported format');
  expect(screen.getByText(/1\.0 KB in listed backups/)).toBeVisible();
  expect(within(damaged.closest('li')!).getByRole('button')).toBeDisabled();
  const buttons = screen.getAllByRole('button', { name: 'Review recovery' });
  await user.click(buttons[1]!);
  const dialog = await screen.findByRole('dialog', { name: 'Recover this manuscript?' });
  expect(dialog).toHaveTextContent('Fixture Author');
  expect(dialog).toHaveTextContent('Revision 2');
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(dialog).not.toBeInTheDocument();
  await user.click(buttons[1]!);
  await user.click(screen.getByRole('button', { name: 'Recover manuscript' }));
  expect(await screen.findByRole('link', { name: /Open The Distant Bell/ })).toHaveAttribute(
    'href',
    '/write/restored-id',
  );
  await user.click(screen.getByRole('button', { name: 'Hide folder backups' }));
  expect(damaged).not.toBeInTheDocument();
});

it('requires ZIP inspection and surfaces a restore error without losing recovery details', async () => {
  const user = userEvent.setup({ applyAccept: false });
  const { calls } = mockApi({
    ['GET ' + root]: { ...fixture, directory: null, error: 'Reconnect the backup drive.' },
    ['POST ' + root + '/inspect-upload']: snapshot,
    ['POST ' + root + '/restore-upload']: json(
      {
        error: { code: 'invalid_backup', message: 'Archive changed since inspection.' },
      },
      400,
    ),
  });
  renderWithApp(<ManuscriptProtection />);
  await screen.findByText('Reconnect the backup drive.');
  const picker = screen.getByLabelText('Choose manuscript backup ZIP');
  const inspect = screen.getByRole('button', { name: 'Inspect manuscript ZIP' });
  await user.upload(picker, new File(['wrong'], 'chapter.md'));
  await screen.findByText('Choose a manuscript backup ZIP.');
  expect(inspect).toBeDisabled();
  await user.upload(picker, new File(['mock zip'], 'draft.zip'));
  await user.click(inspect);
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent('The Distant Bell');
  expect(calls.some(({ path }) => path.endsWith('/restore-upload'))).toBe(false);
  await user.click(within(dialog).getByRole('button', { name: 'Recover manuscript' }));
  expect(await within(dialog).findByText('Archive changed since inspection.')).toBeVisible();
});

it.each([
  [3, /External backup pending.*Last backup/],
  [2, /External backup current.*Last backup/],
])('shows protection for open revision %i', async (revision, label) => {
  mockApi({
    ['GET ' + root]: {
      ...fixture,
      manuscripts: [{ ...fixture.manuscripts[0], state: 'current' }],
    },
  });
  renderWithApp(<ManuscriptProtectionStatus id="book-id" revision={revision} />);
  expect(await screen.findByText(label)).toBeVisible();
  expect(screen.getByRole('link', { name: 'Manage backups' })).toHaveAttribute(
    'href',
    '/settings#backup-recovery',
  );
});

it('does not request host backup paths from a paired browser', () => {
  vi.spyOn(lan, 'onThisComputer').mockReturnValue(false);
  const { calls } = mockApi({});
  renderWithApp(<ManuscriptProtectionStatus id="book-id" revision={2} />);
  expect(screen.getByText('Manage manuscript backups on the host computer.')).toBeVisible();
  expect(calls.some(({ path }) => path.startsWith(root))).toBe(false);
});

it.each([
  [{ ...fixture, manuscripts: [] }, 'External backup pending'],
  [{ ...fixture, manuscripts: [], enabled: false }, 'Automatic backup off'],
  [
    json({ error: { code: 'unavailable', message: 'Offline' } }, 503),
    'External backup unavailable',
  ],
])('reports unresolved or unavailable protection for the saved revision', async (data, label) => {
  mockApi({ ['GET ' + root]: data });
  renderWithApp(<ManuscriptProtectionStatus id="book-id" revision={3} />);
  expect(await screen.findByText(label)).toBeVisible();
});

it('lists an empty folder, then reports when the destination goes offline', async () => {
  const user = userEvent.setup();
  let offline = false;
  mockApi({
    ['GET ' + root]: { ...fixture, canChooseDirectory: false },
    ['GET ' + root + '/snapshots']: () =>
      offline ? json({ error: { code: 'offline', message: 'Folder offline' } }, 409) : [],
  });
  const { queryClient } = renderWithApp(<ManuscriptProtection />);
  await user.click(await screen.findByRole('button', { name: 'Show folder backups' }));
  await screen.findByText('No manuscript backups in this folder.');
  expect(screen.queryByRole('button', { name: 'Choose folder' })).not.toBeInTheDocument();
  offline = true;
  await act(() => queryClient.invalidateQueries({ queryKey: [...protectionKey, 'snapshots'] }));
  await screen.findByText('Folder offline');
  act(() => queryClient.setQueryData(protectionKey, { ...fixture, directory: null }));
  await waitFor(() => expect(screen.queryByText('Folder offline')).not.toBeInTheDocument());
});

it('reports a failed manual backup and keeps the previous history accessible', async () => {
  const user = userEvent.setup();
  let finish!: (status: Protection) => void;
  mockApi({
    ['GET ' + root]: fixture,
    ['POST ' + root + '/backup']: () =>
      new Promise<Protection>((resolve) => {
        finish = resolve;
      }),
  });
  renderWithApp(<ManuscriptProtection />);
  await user.click(await screen.findByRole('button', { name: 'Back up manuscripts now' }));
  expect(screen.getByText('Working…')).toBeVisible();
  finish({
    ...fixture,
    error: 'The drive is full.',
    manuscripts: [{ ...fixture.manuscripts[0]!, state: 'failed', lastSuccessfulAt: null }],
  });
  expect(await screen.findByText('The drive is full.')).toBeVisible();
  expect(screen.queryByText(/Manual backup finished/)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Show folder backups' })).toBeEnabled();
});

it('keeps the recovery action available when settings cannot load', async () => {
  mockApi({
    ['GET ' + root]: json({ error: { code: 'offline', message: 'Could not load settings.' } }, 409),
  });
  renderWithApp(<ManuscriptProtection />);
  expect(await screen.findByText('Could not load settings.')).toBeVisible();
  expect(screen.getByLabelText('Choose manuscript backup ZIP')).toBeEnabled();
});

it('allows ZIP retry after inspection fails and holds the recovery dialog during the restore', async () => {
  const user = userEvent.setup();
  let bad = true;
  let finish!: (result: { id: string; title: string }) => void;
  mockApi({
    ['GET ' + root]: fixture,
    ['POST ' + root + '/inspect-upload']: () =>
      bad
        ? json({ error: { code: 'damaged', message: 'ZIP is damaged.' } }, 400)
        : {
            ...snapshot,
            author: '',
            chapterCount: 1,
            wordCount: null,
            backedUpAt: null,
            savedAt: null,
            manual: false,
          },
    ['POST ' + root + '/restore-upload']: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  renderWithApp(<ManuscriptProtection />);
  await user.upload(
    screen.getByLabelText('Choose manuscript backup ZIP'),
    new File(['zip'], 'draft.zip'),
  );
  const inspect = screen.getByRole('button', { name: 'Inspect manuscript ZIP' });
  await user.click(inspect);
  await screen.findByText('ZIP is damaged.');
  bad = false;
  await user.click(inspect);
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent('1 chapter');
  expect(dialog).toHaveTextContent('Save date unavailable');
  await user.click(within(dialog).getByRole('button', { name: 'Recover manuscript' }));
  await user.keyboard('{Escape}');
  expect(dialog).toBeVisible();
  finish({ id: 'fresh-id', title: snapshot.title });
  expect(await screen.findByRole('link', { name: /Open The Distant Bell/ })).toBeVisible();
});
