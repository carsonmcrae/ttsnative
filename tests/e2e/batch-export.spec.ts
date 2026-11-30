// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify library batch exports produce separate, downloadable audio files.
 * Scope: Select documents, queue their narration, reopen the Exports page and download both MP3s.
 * Does NOT belong: Single-document export options (reader.spec.ts) or queue limits (unit tests).
 */
import { stat } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { pasteText } from './helpers';

test('makes a separate MP3 for each selected document', async ({ page }) => {
  const titles = ['Batch export first', 'Batch export second'] as const;
  await pasteText(page, 'The first short book is ready to read.', titles[0]);
  await pasteText(page, 'The second short book is ready to read.', titles[1]);

  await page.goto('/library');
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  for (const title of titles) {
    await page.getByRole('checkbox', { name: `Select ${title}` }).check();
  }
  await page.getByRole('button', { name: 'Export audio…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export selected documents' });
  await dialog.getByRole('button', { name: 'Queue exports' }).click();
  await expect(dialog.getByRole('status', { name: 'Batch export progress' })).toHaveText(
    '2 of 2 added to Exports.',
  );
  await dialog.getByRole('link', { name: 'View Exports' }).click();
  await expect(page).toHaveURL(/\/exports$/);
  await page.reload();

  for (const title of titles) {
    const downloadLink = page
      .getByRole('article', { name: title })
      .getByRole('link', { name: 'Download' });
    await expect(downloadLink).toBeVisible({ timeout: 90_000 });
    const download = page.waitForEvent('download');
    await downloadLink.click();
    const file = await download;
    expect(file.suggestedFilename()).toBe(`${title}.mp3`);
    expect((await stat(await file.path())).size).toBeGreaterThan(0);
  }
});
