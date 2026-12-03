// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the pre-update backup entry can save a complete library ZIP independently of the installer.
 * Scope: Settings deep link, real archive creation, verification, and browser download.
 * Does NOT belong: Installing Windows updates or manipulating a user's existing profile.
 */
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('pre-update Settings creates, verifies and downloads a complete archive', async ({ page }) => {
  await page.goto('/settings?backup=update#backup-recovery');
  const backups = page.getByRole('region', { name: 'Portable backups' });
  await expect(backups.getByLabel('Backup scope')).toHaveValue('complete');
  await expect(backups.getByText(/save the ZIP to a separate drive/i)).toBeVisible();
  const created = page.waitForResponse(
    (response) => response.url().endsWith('/api/recovery/archives') && response.status() === 201,
  );
  await backups.getByRole('button', { name: 'Create portable backup' }).click();
  const { id, scope } = (await (await created).json()) as { id: string; scope: string };
  expect(scope).toBe('complete');
  const link = page.locator(`a[href="/api/recovery/archives/${id}/download"]`);
  const row = backups.getByRole('listitem').filter({ has: link });
  await row.getByRole('button', { name: 'Verify backup' }).click();
  await expect(backups.getByText(/Backup verified/)).toBeVisible();
  const downloading = page.waitForEvent('download');
  await link.click();
  const archive = await downloading;
  expect(archive.suggestedFilename()).toBe(`TTSNative-backup-${id.slice(0, 8)}.zip`);
  const bytes = await readFile(await archive.path());
  expect(bytes.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
});

test('device preferences can be restored if the local app address changes', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/settings#appearance');
  await page.getByRole('radio', { name: 'Neutral Dark', exact: true }).click();
  await page.goto('/settings?backup=update#backup-recovery');
  const section = page.getByRole('region', { name: 'Device preferences' });
  const downloading = page.waitForEvent('download');
  await section.getByRole('button', { name: 'Download device preferences' }).click();
  const archive = await downloading;
  const filename = 'ttsnative-device-preferences.json';
  expect(archive.suggestedFilename()).toBe(filename);
  const settings = await readFile(await archive.path());
  expect(JSON.parse(settings.toString())).toMatchObject({ preferences: { theme: 'dark' } });

  const next = new URL(page.url());
  next.hostname = next.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
  await page.goto(next.toString());
  await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
  await section.getByLabel('Choose preferences JSON').setInputFiles({
    name: filename,
    mimeType: 'application/json',
    buffer: settings,
  });
  const approval = page.getByRole('dialog', { name: 'Restore device preferences?' });
  await expect(approval).toBeVisible();
  await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
  await approval.getByRole('button', { name: 'Restore preferences' }).click();
  await expect(section.getByText(/^Device preferences restored/)).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
});
