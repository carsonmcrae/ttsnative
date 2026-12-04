// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the host's backup controls and their recovery results.
 * Scope: Creation, inspection, restored-copy location and refusal on a remote device.
 * Does NOT belong: Verifying SQLite bytes, which is covered in the server tests.
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import * as lan from '@/features/lan/LanIndicator';
import { json, mockApi, renderWithApp } from '@/test/render';
import { BackupRecovery } from './BackupRecovery';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const root = '/api/recovery';

function mockRecovery(routes: Parameters<typeof mockApi>[0]) {
  return mockApi({
    'GET /api/recovery/manuscripts': {
      enabled: true,
      directory: null,
      error: null,
      manuscripts: [],
    },
    ...routes,
  });
}

const example = {
  id: 'schema-1-example',
  manifest: { createdAt: '2026-12-01T10:00:00Z', size: 24576, sourceSchema: 1 },
  compatible: true,
};

const portableArchive = {
  id: 'a'.repeat(32),
  compatible: true,
  scope: 'complete',
  schemaVersion: 22,
  size: 912_000,
  createdAt: '2026-12-01T10:00:00Z',
  contents: { 'ltts.sqlite3': 512_000, exports: 400_000 },
};

it('opens the update backup path with Complete selected and sends that archive scope', async () => {
  const user = userEvent.setup();
  const { calls } = mockRecovery({
    [`GET ${root}/archives`]: [],
    [`GET ${root}`]: [],
    [`POST ${root}/archives`]: {},
  });
  renderWithApp(<BackupRecovery />, {
    path: '/settings',
    route: '/settings?backup=update#backup-recovery',
  });
  expect(screen.getByLabelText('Backup scope')).toHaveValue('complete');
  expect(screen.getByText(/save the ZIP to a separate drive/i)).toBeVisible();
  expect(screen.getByText(/manuscripts, revisions, comments/)).toBeVisible();
  expect(screen.getByRole('link', { name: 'Return to About & updates' })).toHaveAttribute(
    'href',
    '/settings#about',
  );
  await user.click(screen.getByRole('button', { name: 'Create portable backup' }));
  await screen.findByText(/Backup created/);
  expect(calls.find(({ method }) => method === 'POST')?.body).toBe('{"scope":"complete"}');
});

it('creates, verifies and restores a separate copy', async () => {
  const user = userEvent.setup();
  const records: (typeof example)[] = [];
  mockRecovery({
    [`GET ${root}/archives`]: [],
    [`GET ${root}`]: () => records,
    [`POST ${root}`]: () => {
      records.push(example);
      return example;
    },
    [`POST ${root}/${example.id}/verify`]: example,
    [`POST ${root}/${example.id}/restore-copy`]: { directory: 'test/recovery/restored-copy' },
  });
  renderWithApp(<BackupRecovery />);
  await screen.findByText('No database checkpoints yet.');
  await user.click(screen.getByRole('button', { name: 'Create database checkpoint' }));
  await screen.findByText('Checkpoint created and its restored copy verified.');
  await user.click(screen.getByRole('button', { name: 'Verify' }));
  await screen.findByText('Checksum, database integrity and relationships verified.');
  await user.click(screen.getByRole('button', { name: 'Restore to a new folder' }));
  expect(
    await screen.findByText(/Verified database copy saved to test\/recovery\/restored-copy/),
  ).toBeVisible();
});

it('shows incompatible and damaged items and reports a failed creation', async () => {
  const user = userEvent.setup();
  mockRecovery({
    [`GET ${root}/archives`]: [],
    [`GET ${root}`]: [
      { ...example, compatible: false },
      { id: 'damaged', compatible: false, manifest: null },
    ],
    [`POST ${root}`]: () =>
      json({ error: { code: 'insufficient_disk_space', message: 'Drive full.' } }, 507),
  });
  renderWithApp(<BackupRecovery />);
  await screen.findByText(/Requires a newer app/);
  expect(screen.getByText('Damaged checkpoint manifest')).toBeInTheDocument();
  expect(
    screen.getAllByRole('button', { name: 'Verify' }).every((b) => b.hasAttribute('disabled')),
  ).toBe(true);
  await user.click(screen.getByRole('button', { name: 'Create database checkpoint' }));
  await screen.findByText('Drive full.');
});

it('explains where a remote user can manage recovery', () => {
  vi.spyOn(lan, 'onThisComputer').mockReturnValue(false);
  const calls = mockRecovery({}).calls;
  renderWithApp(<BackupRecovery />);
  expect(screen.getByText('Manage backups on the computer running TTSNative.')).toBeInTheDocument();
  expect(calls.some((call) => call.path.startsWith(root))).toBe(false);
});

it('offers backup scopes, verification, download and a separate restore', async () => {
  const user = userEvent.setup();
  const archiveRoot = root + '/archives';
  let created = false;
  const archivePath = `${archiveRoot}/${portableArchive.id}`;
  const { calls } = mockRecovery({
    ['GET ' + root]: [],
    ['GET ' + archiveRoot]: () => (created ? [portableArchive] : []),
    ['POST ' + archiveRoot]: () => {
      created = true;
      return portableArchive;
    },
    [`POST ${archivePath}/verify`]: portableArchive,
    [`POST ${archivePath}/restore-copy`]: {
      directory: 'test/recovered-library',
    },
  });
  renderWithApp(<BackupRecovery />);
  const portable = within(screen.getByRole('region', { name: 'Portable backups' }));
  await user.selectOptions(portable.getByLabelText('Backup scope'), 'complete');
  await user.click(portable.getByRole('button', { name: 'Create portable backup' }));
  await portable.findByText(/Backup created/);
  expect(
    calls.some((call) => call.path === archiveRoot && call.body === '{"scope":"complete"}'),
  ).toBe(true);
  expect(await portable.findByRole('link', { name: 'Download' })).toHaveAttribute(
    'href',
    `${archivePath}/download`,
  );
  await user.click(portable.getByRole('button', { name: 'Verify backup' }));
  await portable.findByText(/Backup verified/);
  await user.click(portable.getByRole('button', { name: 'Restore separate library' }));
  await portable.findByText(/Recovered library saved to test\/recovered-library/);
});

it('identifies automatic pre-update backups and uses the saved archive for recovery actions', async () => {
  const user = userEvent.setup();
  const archiveRoot = root + '/archives';
  const automatic = {
    ...portableArchive,
    id: 'b'.repeat(32),
    origin: 'pre-update',
    sourceVersion: '2.5.0',
  };
  const automaticPath = `${archiveRoot}/${automatic.id}`;
  const { calls } = mockRecovery({
    [`GET ${root}`]: [],
    [`GET ${archiveRoot}`]: [
      automatic,
      { ...automatic, id: 'c'.repeat(32), sourceVersion: null },
      { ...portableArchive, id: 'd'.repeat(32), origin: null, sourceVersion: '2.5.0' },
      portableArchive,
    ],
    [`POST ${automaticPath}/verify`]: automatic,
    [`POST ${automaticPath}/restore-copy`]: { directory: 'test/recovered-library' },
  });
  renderWithApp(<BackupRecovery />);
  const portable = within(screen.getByRole('region', { name: 'Portable backups' }));
  await portable.findByText('Automatic pre-update backup · TTSNative 2.5.0');
  const [versioned, unversioned, manual, legacy] = portable
    .getAllByRole('listitem')
    .map((row) => within(row));
  expect(unversioned!.getByText('Automatic pre-update backup')).toBeVisible();
  expect(manual!.queryByText(/automatic pre-update backup/i)).not.toBeInTheDocument();
  expect(legacy!.queryByText(/automatic pre-update backup/i)).not.toBeInTheDocument();
  expect(versioned!.getByRole('link', { name: 'Download' })).toHaveAttribute(
    'href',
    `${automaticPath}/download`,
  );
  await user.click(versioned!.getByRole('button', { name: 'Verify backup' }));
  await portable.findByText(/Backup verified/);
  await user.click(versioned!.getByRole('button', { name: 'Restore separate library' }));
  await portable.findByText(/Recovered library saved to test\/recovered-library/);
  expect(calls.filter(({ method }) => method === 'POST').map(({ path }) => path)).toEqual([
    `${automaticPath}/verify`,
    `${automaticPath}/restore-copy`,
  ]);
});

it('reports an unavailable portable listing and keeps a damaged archive downloadable', async () => {
  const user = userEvent.setup();
  const archiveRoot = root + '/archives';
  let listed = false;
  const damaged = {
    id: 'd'.repeat(32),
    compatible: false,
    scope: null,
    createdAt: null,
    contents: {},
  };
  const complete = {
    ...damaged,
    id: 'c'.repeat(32),
    compatible: true,
    scope: 'essential',
    createdAt: '2026-12-01T10:00:00Z',
    size: 2048,
    contents: { 'future-data': 1024 },
  };
  let finish = () => {};
  mockRecovery({
    ['GET ' + root]: () =>
      json({ error: { code: 'unavailable', message: 'Checkpoints unavailable.' } }, 503),
    ['GET ' + archiveRoot]: () =>
      listed
        ? [damaged, complete]
        : json({ error: { code: 'unavailable', message: 'Listing unavailable.' } }, 503),
    ['POST ' + archiveRoot]: () =>
      new Promise((resolve) => {
        finish = () => {
          listed = true;
          resolve(complete);
        };
      }),
  });
  renderWithApp(<BackupRecovery />);
  expect(await screen.findByText('Checkpoints unavailable.')).toBeVisible();
  expect(await screen.findByText('Listing unavailable.')).toBeVisible();
  const portable = within(screen.getByRole('region', { name: 'Portable backups' }));
  const scope = portable.getByLabelText('Backup scope');
  await user.selectOptions(scope, 'complete');
  await user.selectOptions(scope, 'essential');
  await user.click(portable.getByRole('button', { name: 'Create portable backup' }));
  expect(await portable.findByText(/Checking library files/)).toBeVisible();
  expect(scope).toBeDisabled();
  finish();
  expect(await portable.findByText('Backup needs a newer app or verification')).toBeVisible();
  expect(portable.getByText(/future-data/)).toBeVisible();
  const failed = within(portable.getAllByRole('listitem')[0]!);
  expect(failed.getByRole('link', { name: 'Download' })).toHaveAttribute('download');
  expect(failed.getByRole('button', { name: 'Verify backup' })).toBeDisabled();
  expect(failed.getByRole('button', { name: 'Restore separate library' })).toBeDisabled();
});

it('reports progress while creating a database checkpoint and prevents a second click', async () => {
  let finish = () => {};
  mockRecovery({
    ['GET ' + root]: [],
    ['GET ' + root + '/archives']: [],
    ['POST ' + root]: () =>
      new Promise((resolve) => {
        finish = () => resolve(example);
      }),
  });
  const user = userEvent.setup();
  renderWithApp(<BackupRecovery />);
  const create = screen.getByRole('button', { name: 'Create database checkpoint' });
  await user.click(create);
  expect(await screen.findByText('Working…')).toBeVisible();
  expect(create).toBeDisabled();
  finish();
  expect(
    await screen.findByText('Checkpoint created and its restored copy verified.'),
  ).toBeVisible();
});
