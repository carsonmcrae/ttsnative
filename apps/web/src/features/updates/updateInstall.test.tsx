// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the verified backup and signed-updater flow in the desktop update dialog.
 * Scope: User consent, backup completion and failure, the updater bridge, and progress feedback.
 * Does NOT belong: Real Windows installer or library mutation trials.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Manuscript } from '@/features/manuscripts/manuscriptData';
import { useManuscriptDraft } from '@/features/manuscripts/useManuscriptDraft';
import { PortableBackups } from '@/features/settings/PortableBackups';
import { json, mockApi } from '@/test/render';
import { UpdateDialog } from './UpdateDialog';
import { UpdatesProvider, useUpdates } from './UpdatesProvider';

const tauri = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', async () => {
  const { TestTauriChannel: Channel } = await import('@/test/tauriChannel');
  return { invoke: tauri.invoke, Channel };
});

const UPDATE = { version: '2.1.0', date: '2026-11-02', notes: 'A faster reader.' };
const BACKUP_ROUTE = 'POST /api/recovery/archives';
const BACKUP = { id: 'a'.repeat(32), scope: 'complete', compatible: true };

function InstallDialog() {
  const [open, setOpen] = useState(true);
  return <UpdateDialog update={UPDATE} open={open} onOpenChange={setOpen} />;
}

function renderInstall(extra?: ReactNode) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <UpdatesProvider>
        {extra}
        <InstallDialog />
      </UpdatesProvider>
    </QueryClientProvider>,
    { wrapper: MemoryRouter },
  );
  return userEvent.setup();
}

async function beginInstall(user: ReturnType<typeof userEvent.setup>) {
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: 'Install and restart' }));
  return dialog;
}

it('freezes manuscript edits during backup and accepts edits again after an update fails', async () => {
  const manuscript: Manuscript = {
    id: 'draft',
    title: 'My book',
    author: '',
    chapters: [],
    revision: 1,
    updatedAt: '2026-12-01T00:00:00Z',
    createdAt: '2026-12-01T00:00:00Z',
    createdAtInferred: false,
    wordCount: 0,
    chapterCount: 0,
  };
  let finishBackup!: (result: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    finishBackup = resolve;
  });
  mockApi({ [BACKUP_ROUTE]: () => pending });
  function Draft() {
    const { draft, setDraft } = useManuscriptDraft(manuscript);
    return (
      <label>
        Draft title
        <input
          value={draft.title}
          onChange={(event) => setDraft({ ...draft, title: event.currentTarget.value })}
        />
      </label>
    );
  }
  const user = renderInstall(<Draft />);
  const field = screen.getByLabelText('Draft title');
  const dialog = within(await beginInstall(user));
  expect(await dialog.findByText('Creating and verifying a Complete backup…')).toBeVisible();
  fireEvent.change(field, { target: { value: 'Queued during update' } });
  expect(field).toHaveValue('My book');
  finishBackup(json({ error: { code: 'busy', message: 'Backup unavailable.' } }, 409));
  expect(await dialog.findByText(/Backup unavailable/)).toBeVisible();
  fireEvent.change(field, { target: { value: 'Edited after failure' } });
  expect(field).toHaveValue('Edited after failure');
});

function mockInstaller(install: (args: Record<string, unknown>) => unknown) {
  tauri.invoke.mockImplementation(async (command: string, args: Record<string, unknown>) => {
    if (command === 'update_check') return { status: 'available', update: UPDATE };
    if (command === 'update_install') return install(args);
    return undefined;
  });
}

beforeEach(() => {
  (window as { __TTSNATIVE_DESKTOP__?: boolean }).__TTSNATIVE_DESKTOP__ = true;
  mockApi({ [BACKUP_ROUTE]: BACKUP });
  mockInstaller(() => undefined);
});

afterEach(() => {
  delete (window as { __TTSNATIVE_DESKTOP__?: boolean }).__TTSNATIVE_DESKTOP__;
  tauri.invoke.mockReset();
  vi.unstubAllGlobals();
});

it('installs only after confirmation, showing each step', async () => {
  let finish: () => void = () => undefined;
  let finishBackup: (backup: typeof BACKUP) => void = () => undefined;
  const { calls } = mockApi({
    [BACKUP_ROUTE]: () =>
      new Promise<typeof BACKUP>((resolve) => {
        finishBackup = resolve;
      }),
  });
  function RetryWhileBusy() {
    const updates = useUpdates();
    return (
      <button type="button" onClick={() => void updates.installNow()}>
        Repeat install request
      </button>
    );
  }
  mockInstaller(({ onEvent }) => {
    const channel = onEvent as { onmessage: (event: unknown) => void };
    channel.onmessage({ event: 'downloading', downloaded: 50, total: 100 });
    return new Promise<void>((resolve) => {
      finish = () => {
        channel.onmessage({ event: 'downloading', downloaded: 60, total: null });
        resolve();
      };
    });
  });
  const user = renderInstall(<RetryWhileBusy />);
  const repeat = screen.getByText('Repeat install request');
  const dialog = await screen.findByRole('dialog', { name: 'TTSNative 2.1.0 is available' });
  expect(within(dialog).getByText('A faster reader.')).toBeInTheDocument();
  const install = within(dialog).getByRole('button', { name: 'Install and restart' });
  expect(install).toBeEnabled();
  expect(calls).toHaveLength(0);
  await user.click(install);
  expect(
    await within(dialog).findByText('Creating and verifying a Complete backup…'),
  ).toBeVisible();
  expect(install).toBeDisabled();
  repeat.click();
  expect(calls.map(({ body }) => body)).toEqual(['{"scope":"complete","origin":"pre-update"}']);
  expect(tauri.invoke).not.toHaveBeenCalledWith('update_install', expect.anything());
  finishBackup(BACKUP);
  expect(await within(dialog).findByText('Downloading the update… 50%')).toBeInTheDocument();
  await user.keyboard('{Escape}');
  expect(dialog).toBeInTheDocument();
  finish();
  expect(await within(dialog).findByText('Downloading the update…')).toBeInTheDocument();
});

it('shows verification and installation, and explains a failed update', async () => {
  let progress: (event: unknown) => void = () => undefined;
  let fail: (error: Error) => void = () => undefined;
  mockInstaller(({ onEvent }) => {
    const channel = onEvent as { onmessage: (event: unknown) => void };
    progress = channel.onmessage;
    return new Promise<void>((_resolve, reject) => {
      fail = reject;
    });
  });
  const user = renderInstall();
  const dialog = await screen.findByRole('dialog');
  expect(tauri.invoke).not.toHaveBeenCalledWith('update_install', expect.anything());
  await user.click(within(dialog).getByRole('button', { name: 'Install and restart' }));
  await waitFor(() =>
    expect(tauri.invoke).toHaveBeenCalledWith('update_install', expect.anything()),
  );
  act(() => progress({ event: 'retrying', attempt: 2, attempts: 4, download: false }));
  expect(within(dialog).getByText(/Retrying the update check… Attempt 2 of 4/)).toBeVisible();
  act(() => progress({ event: 'downloading', downloaded: 75, total: 100 }));
  expect(within(dialog).getByText(/Downloading the update… 75%/)).toBeVisible();
  act(() => progress({ event: 'retrying', attempt: 3, attempts: 4, download: true }));
  expect(within(dialog).getByText(/Restarting the update download… Attempt 3 of 4/)).toBeVisible();
  expect(within(dialog).queryByText(/75%/)).not.toBeInTheDocument();
  expect(within(dialog).getByRole('button', { name: 'Not now' })).toBeDisabled();
  act(() => progress({ event: 'downloading', downloaded: 4, total: 100 }));
  expect(within(dialog).getByText(/Downloading the update… 4%/)).toBeVisible();
  act(() => progress({ event: 'verifying' }));
  expect(within(dialog).getByText('Checking the update’s signature…')).toBeVisible();
  act(() => progress({ event: 'installing' }));
  expect(within(dialog).getByText(/Starting the installer/)).toBeVisible();
  await act(() => fail(new Error('The signature did not match.')));
  const alert = await within(dialog).findByRole('alert');
  expect(alert).toHaveTextContent('The update wasn’t installed');
  expect(alert).toHaveTextContent('The signature did not match.');
  const installs = tauri.invoke.mock.calls.filter(([command]) => command === 'update_install');
  expect(installs).toHaveLength(1);
  const { reference } = installs[0]?.[1] as { reference: string };
  expect(reference).toMatch(/^TTS-[0-9a-f]{16}$/);
  expect(alert).toHaveTextContent(reference);
  expect(within(alert).getByRole('link', { name: /ttsnative\.com/ })).toHaveAttribute(
    'href',
    'https://ttsnative.com/#download',
  );
  expect(within(dialog).getByRole('button', { name: 'Try again' })).toBeEnabled();
  await user.click(within(dialog).getByRole('button', { name: 'Not now' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('refreshes an already-open list after a backup survives a failed update', async () => {
  const archive = {
    ...BACKUP,
    origin: 'pre-update',
    sourceVersion: '2.0.0',
    createdAt: '2026-11-01T10:00:00Z',
    schemaVersion: 22,
    size: 1024,
    contents: {},
  };
  let created = false;
  let finishListing: () => void = () => undefined;
  mockApi({
    'GET /api/recovery/archives': () =>
      created
        ? new Promise<(typeof archive)[]>((resolve) => {
            finishListing = () => resolve([archive]);
          })
        : [],
    [BACKUP_ROUTE]: () => {
      created = true;
      return archive;
    },
  });
  mockInstaller(() => {
    throw new Error('The update download stopped.');
  });
  const user = renderInstall(<PortableBackups beforeUpdate={false} />);
  await screen.findByText('No portable backups yet.');
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: 'Install and restart' }));
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'The update download stopped.',
  );
  await user.click(within(dialog).getByRole('button', { name: 'Not now' }));
  finishListing();
  expect(await screen.findByText('Automatic pre-update backup · TTSNative 2.0.0')).toBeVisible();
});

it('tells the user when the final native backup fails and allows another attempt', async () => {
  const installer = vi.fn(({ onEvent }: Record<string, unknown>) => {
    const channel = onEvent as { onmessage: (event: unknown) => void };
    channel.onmessage({ event: 'backup' });
    throw new Error('The final verified backup could not be created.');
  });
  mockInstaller(installer);
  const user = renderInstall();
  const dialog = await beginInstall(user);
  const alert = await within(dialog).findByRole('alert');
  expect(alert).toHaveTextContent('The library backup could not be verified');
  expect(alert).toHaveTextContent('The final verified backup could not be created.');
  await user.click(within(dialog).getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(installer).toHaveBeenCalledTimes(2));
});

it.each([
  [
    json(
      { error: { code: 'insufficient_space', message: 'Free space on the backup drive.' } },
      409,
    ),
    'Free space on the backup drive.',
  ],
  [
    json(
      { error: { code: 'backup_busy', message: 'A library backup is already being created.' } },
      409,
    ),
    'A library backup is already being created.',
  ],
  [
    json({ ...BACKUP, compatible: false }, 201),
    'TTSNative could not confirm the Complete library backup.',
  ],
  [
    json({ ...BACKUP, scope: 'essential' }, 201),
    'TTSNative could not confirm the Complete library backup.',
  ],
  [json(null, 201), 'TTSNative could not confirm the Complete library backup.'],
])(
  'does not start the installer when the Complete backup is unavailable (%#)',
  async (response, message) => {
    let result: unknown = response;
    mockApi({ [BACKUP_ROUTE]: () => result });
    const user = renderInstall();
    const dialog = await beginInstall(user);
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('The library backup could not be verified');
    expect(alert).toHaveTextContent(message);
    expect(tauri.invoke).not.toHaveBeenCalledWith('update_install', expect.anything());
    result = BACKUP;
    await user.click(within(dialog).getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(tauri.invoke).toHaveBeenCalledWith('update_install', expect.anything()),
    );
  },
);
