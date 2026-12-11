// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Restore a portable backup selected from the host's file picker.
 * Scope: Explicit selection and confirmation, raw ZIP upload, retry and recovered-library location.
 * Does NOT belong: Verifying the archive format or replacing the active database.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { json, mockApi, renderWithApp } from '@/test/render';
import { BackupRecovery } from './BackupRecovery';

const root = '/api/recovery/archives';
const target = root + '/restore-upload';
const archive = () => {
  const endOfDirectory = new Uint8Array(22);
  endOfDirectory.set([0x50, 0x4b, 5, 6]);
  return new File([endOfDirectory], 'Library backup.ZIP', { type: 'application/x-zip-compressed' });
};

function open(upload: () => unknown) {
  const user = userEvent.setup();
  const { calls } = mockApi({
    'GET /api/recovery/manuscripts': {
      enabled: true,
      directory: null,
      error: null,
      manuscripts: [],
    },
    'GET /api/recovery': [],
    ['GET ' + root]: [],
    ['POST ' + target]: upload,
  });
  renderWithApp(<BackupRecovery />);
  const settings = within(screen.getByRole('region', { name: 'Portable backups' }));
  return {
    user,
    calls,
    settings,
    input: settings.getByLabelText<HTMLInputElement>('Choose backup ZIP'),
    restore: settings.getByRole('button', { name: 'Restore ZIP as separate library' }),
  };
}

it('shows the selected size and sends a raw ZIP only after the host requests a separate restore', async () => {
  let finish!: (value: unknown) => void;
  const { user, calls, settings, input, restore } = open(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const file = archive();
  expect(restore).toBeDisabled();
  expect(input).toHaveAccessibleDescription(/restore a separate library/);
  await user.upload(input, file);
  expect(settings.getByText('Library backup.ZIP · 22 B')).toBeVisible();
  expect(calls.filter((c) => c.path === target)).toHaveLength(0);
  await user.click(restore);
  expect(await settings.findByText('Uploading and restoring the selected backup…')).toBeVisible();
  expect(input).toBeDisabled();
  expect(restore).toBeDisabled();
  expect(settings.getByRole('button', { name: 'Create portable backup' })).toBeDisabled();
  const upload = calls.find((c) => c.path === target);
  expect(upload?.method).toBe('POST');
  expect(upload?.body).toBeInstanceOf(Blob);
  expect(upload?.body).toMatchObject({ size: 22, type: 'application/zip' });
  await act(async () => finish(json({ directory: 'test/recovered-copy' }, 201)));
  expect(
    await settings.findByText('Recovered library saved to test/recovered-copy.'),
  ).toBeVisible();
  expect(input.value).toBe('');
  expect(restore).toBeDisabled();
  expect(settings.queryByText(/22 B/)).toBeNull();
  await user.upload(input, file);
  expect(settings.queryByText(/Recovered library saved/)).toBeNull();
  expect(restore).toBeEnabled();
});

it('rejects a non-ZIP selection and retains the chosen backup for retry after server validation fails', async () => {
  let tries = 0;
  const { user, calls, settings, input, restore } = open(() =>
    ++tries === 1
      ? json({ error: { code: 'bad_backup', message: 'Invalid backup manifest.' } }, 422)
      : json({ directory: 'test/retried' }, 201),
  );
  fireEvent.change(input, { target: { files: [new File(['test'], 'notes.txt')] } });
  expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(input).toHaveAccessibleDescription(/Choose a .zip backup file/);
  expect(restore).toBeDisabled();
  fireEvent.change(input, { target: { files: [] } });
  expect(input).toHaveAttribute('aria-invalid', 'false');
  expect(restore).toBeDisabled();
  await user.upload(input, archive());
  await user.click(restore);
  expect(await settings.findByText('Invalid backup manifest.')).toBeVisible();
  expect(restore).toBeEnabled();
  await user.click(restore);
  await waitFor(() =>
    expect(settings.getByText('Recovered library saved to test/retried.')).toBeVisible(),
  );
  expect(calls.filter((c) => c.path === target)).toHaveLength(2);
  expect(settings.queryByText('Invalid backup manifest.')).toBeNull();
});
