// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify library batch exports produce separate, downloadable audio files.
 * Scope: Real MP3 downloads and a simulated long-running queue at phone widths.
 * Does NOT belong: Single-document export options (reader.spec.ts) or queue limits (unit tests).
 */
import { stat } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { pasteText } from './helpers';

test('keeps export times and controls visible on a narrow screen @mobile', async ({ page }) => {
  const job = {
    id: 'd'.repeat(32),
    kind: 'export',
    status: 'running',
    progress: 0.4,
    message: 'Generated 4 of 10 sentences',
    createdAt: new Date().toISOString(),
  };
  await page.route('**/api/exports', (route) =>
    route.fulfill({
      json: [
        {
          job,
          title: 'Long book',
          format: 'wav',
          sentences: 10,
          savedSentences: 4,
          workingBytes: 2048,
        },
      ],
    }),
  );
  await page.route('**/api/exports/queue', (route) =>
    route.fulfill({
      json: {
        timing: {
          jobId: job.id,
          elapsedS: 3723,
          chapter: 12,
          chapterRemainingS: 240,
          queueRemainingS: 7200,
        },
      },
    }),
  );
  await page.goto('/exports');
  const card = page.getByRole('article', { name: 'Long book' });
  await expect(card.getByText('1:02:03')).toBeVisible();
  await expect(card.getByText('Chapter 12 remaining')).toBeVisible();
  await expect(card.getByText('About 4 min')).toBeVisible();
  await expect(card.getByText('About 2 h')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Pause' })).toBeEnabled();
  expect(await card.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
});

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
