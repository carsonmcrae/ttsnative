// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the selected-page PDF review and corrected document storage in a real browser.
 * Scope: Browser picker, bounded PDFium extraction, preview without a library entry, and explicit save.
 * Does NOT belong: Optional Tesseract setup or recognition quality.
 */
import { expect, test } from '@playwright/test';
import path from 'node:path';

test('reviews a PDF page and imports only the corrected text', async ({ page }) => {
  await page.goto('/library');
  await page.getByRole('button', { name: 'More import options' }).click();
  await page.getByRole('button', { name: 'Review a scanned PDF' }).click();
  const dialog = page.getByRole('dialog', { name: 'Review a scanned PDF' });
  const picker = dialog.getByLabel('Choose PDF file');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), picker.press('Space')]);
  await chooser.setFiles(path.join('tests', 'fixtures', 'documents', 'sample.pdf'));
  await expect(dialog.getByText('sample.pdf', { exact: true })).toBeVisible();
  await dialog.getByLabel('First page').fill('2');
  await dialog.getByLabel('Last page (optional)').fill('2');
  await dialog.getByRole('button', { name: 'Preview pages' }).click();
  const text = dialog.getByRole('textbox', { name: 'Page 2 text' });
  await expect(text).toHaveValue(/boats returned/);
  await expect(dialog.getByRole('textbox', { name: 'Page 3 text' })).toHaveCount(0);
  await expect(page).toHaveURL(/\/library$/);
  await text.fill('Corrected preview test. The boats came back at dusk.');
  await dialog.getByRole('button', { name: 'Add to library' }).click();
  await expect(page).toHaveURL(/\/read\/[0-9a-f]{32}$/);
  await expect(page.getByText('The boats came back at dusk.')).toBeVisible();
  const experience = page.getByRole('region', { name: 'Reading experience' });
  await expect(experience.getByText('Page 2', { exact: true })).toBeVisible();
});
