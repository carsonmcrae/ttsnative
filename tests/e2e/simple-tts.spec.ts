// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify that Simple TTS reads real audio in the app without importing a Library entry.
 * Scope: Desktop navigation, paste and file opening, and the narrow-phone experience.
 * Does NOT belong: Document library ingestion and other player surfaces.
 */
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { expectNarrationAudio } from './helpers';

async function chooseVoice(page: Page, name: string) {
  await page.getByRole('button', { name: /^Voice: .*Change voice$/ }).click();
  await page.getByRole('textbox', { name: 'Search voices' }).fill(name);
  await page.getByRole('option', { name: new RegExp(`^${name}\\b`) }).click();
}

async function listen(page: Page, voiceId: string) {
  const prepared = page.waitForResponse((response) => {
    const endpoint = new URL(response.url()).pathname;
    return endpoint === '/api/voices/' + voiceId + '/preview';
  });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  expectNarrationAudio(await prepared);
  await expect(page.getByText('Finished reading')).toBeVisible();
}

test('pastes and reads with a chosen voice, then opens and edits a file outside the Library', async ({
  page,
  request,
}) => {
  const origin = await (await request.get('/api/documents')).text();
  await page.goto('/library');
  await page.getByRole('link', { name: 'Simple TTS', exact: true }).click();
  await expect(page).toHaveTitle(/Simple TTS/);
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeDisabled();
  const editor = page.getByLabel('Text to read');
  await editor.fill('a'.repeat(6001));
  await expect(page.getByText(/longer than 6,000 characters/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeDisabled();
  await editor.fill('The small garden is quiet this morning.');
  const voice = 'kokoro:bm_george';
  await chooseVoice(page, 'George');
  const sample = page.waitForResponse((response) =>
    response.url().endsWith('/api/voices/' + voice + '/preview'),
  );
  await page.getByRole('button', { name: 'Preview voice' }).click();
  expectNarrationAudio(await sample);
  await page.getByRole('button', { name: 'Stop preview' }).click();
  await expect(editor).toHaveValue('The small garden is quiet this morning.');
  await listen(page, voice);
  await page
    .getByLabel('Open file')
    .setInputFiles(path.join('tests', 'fixtures', 'documents', 'sample.docx'));
  await expect(editor).toHaveValue(/Thank you for reading/);
  await editor.fill('A few words were added to the open document.');
  await listen(page, voice);
  expect(await (await request.get('/api/documents')).text()).toBe(origin);
  await page.getByRole('link', { name: 'Library', exact: true }).click();
  await page.getByRole('link', { name: 'Simple TTS', exact: true }).click();
  await expect(editor).toHaveValue('');
});

test('fits the phone and plays a short passage @mobile', async ({ page }) => {
  await page.goto('/library');
  await page.getByRole('link', { name: 'TTS', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Simple TTS' })).toBeVisible();
  await expect(page.getByLabel('Open file')).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  );
  await page.getByLabel('Text to read').fill('A short passage plays on the phone.');
  await chooseVoice(page, 'Heart');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeInViewport();
  await listen(page, 'kokoro:af_heart');
});
