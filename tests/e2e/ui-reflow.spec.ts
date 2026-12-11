// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Guard shared dialogs and feedback against clipped text and lost keyboard focus.
 * Scope: Populated Library, long document names, and mobile feedback with recovery actions.
 * Does NOT belong: Native file browsing or testing the complete Settings and Library workflows.
 */
import { expect, test } from '@playwright/test';
import { pasteText, seriousViolations } from './helpers';

test('Library dialogs wrap long titles and restore keyboard focus', async ({ page, request }) => {
  const title = 'NorthHarborArchivesVolume'.repeat(7);
  const document = await request.post('/api/documents/text', {
    headers: { 'X-LTTS-Client': 'web' },
    data: { title, text: 'An unobstructed view of the lighthouse from the boat.' },
  });
  expect(document.status()).toBe(201);

  await page.setViewportSize({ width: 320, height: 600 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto('/library');
  const paste = page.getByRole('button', { name: 'Paste text', exact: true }).first();
  await paste.press('Enter');
  const pasteDialog = page.getByRole('dialog', { name: 'Paste text' });
  const close = pasteDialog.getByRole('button', { name: 'Close' });
  await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(pasteDialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await pasteDialog.getByRole('textbox', { name: 'Text', exact: true }).fill('Harbor log.');
  await pasteDialog.getByRole('button', { name: 'Add to library' }).hover();
  expect(await seriousViolations(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(paste).toBeFocused();

  const actions = page.getByRole('button', { name: `Options for ${title}`, exact: true });
  await actions.press('Enter');
  await page.getByRole('button', { name: 'Delete…', exact: true }).press('Enter');
  const confirmation = page.getByRole('dialog', { name: 'Delete this document?' });
  const explanation = confirmation.getByText(title, { exact: false });
  await expect(explanation).toBeVisible();
  expect(await explanation.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
    await explanation.evaluate((element) => element.clientWidth),
  );
  await expect(confirmation.getByRole('button', { name: 'Cancel' })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await expect(actions).toBeFocused();
});

test('Settings errors keep long details and the retry action inside the banner', async ({
  page,
}) => {
  const details = 'LocalPlaybackPreferences'.repeat(8);
  await page.route('**/api/preferences', (route) =>
    route.fulfill({
      status: 503,
      json: {
        error: {
          code: 'preferences_unavailable',
          message: `Reading the local preference file failed. File reference ${details}`,
        },
      },
    }),
  );
  await page.setViewportSize({ width: 320, height: 600 });
  await page.goto('/settings#playback');
  const banner = page.getByRole('alert').filter({ hasText: 'Couldn’t load playback preferences' });
  const retry = banner.getByRole('button', { name: 'Retry' });
  await retry.scrollIntoViewIfNeeded();
  expect(await banner.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
    await banner.evaluate((element) => element.clientWidth),
  );
  await expect(retry).toBeInViewport({ ratio: 1 });
  await retry.click({ trial: true });
});

test('a long bookmark error stays inside a dismissible mobile notification', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await pasteText(page, 'The lighthouse came into view as the ferry passed the breakwater.');
  await page.route('**/api/documents/*/bookmarks', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          status: 503,
          json: {
            error: {
              code: 'bookmark_unavailable',
              message: `Bookmark could not be saved to ${'LocalLibraryData'.repeat(9)}`,
            },
          },
        })
      : route.continue(),
  );
  await page.getByRole('button', { name: 'Bookmark this sentence' }).first().click();
  const toast = page.getByRole('alert').filter({ hasText: 'Bookmark not saved' });
  await expect(toast).toBeVisible();
  expect(await toast.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
    await toast.evaluate((element) => element.clientWidth),
  );
  await toast.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(toast).toBeHidden();
});
