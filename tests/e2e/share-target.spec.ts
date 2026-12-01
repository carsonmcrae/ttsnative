// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify a real Chromium multipart navigation from picker to reader.
 * Scope: Browser-provided fetch metadata, original file bytes, and the normal document importer.
 * Does NOT belong: Registering the share target with the native Android share sheet.
 */
import { expect, test } from '@playwright/test';

test('imports an OS-style multipart navigation into the reader', async ({ page }) => {
  await page.goto('/library');
  await expect(page.getByRole('heading', { name: 'Library', level: 1, exact: true })).toBeVisible();
  await page.evaluate(() => {
    const form = document.createElement('form');
    form.action = '/share-target';
    form.method = 'POST';
    form.enctype = 'multipart/form-data';
    const input = document.createElement('input');
    input.type = 'file';
    input.name = 'document';
    input.id = 'share-document';
    const submit = document.createElement('button');
    submit.textContent = 'Share test file';
    form.append(input, submit);
    document.body.append(form);
  });
  await page.locator('#share-document').setInputFiles({
    name: 'Browser share.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('This text came from a multipart browser navigation.'),
  });
  await page.getByRole('button', { name: 'Share test file' }).click();
  await expect(page).toHaveURL(/\/read\/[0-9a-f]{32}$/);
  await expect(page.getByRole('heading', { name: 'Browser share' })).toBeVisible();
  await expect(page.getByText('This text came from a multipart browser navigation.')).toBeVisible();
});
