// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify first-launch lessons and Help in real browsers.
 * Scope: Completion and skip, offline dialogue help, live guide target checks and both Bella matches.
 * Does NOT belong: Backend search indexing internals and individual audio engine checks.
 */
import { expect, test } from '@playwright/test';
import { GUIDE_TARGETS, guidePath } from '../../apps/web/src/features/help/articles';
import { pasteText, seriousViolations } from './helpers';

test('new users can finish the walkthrough, learn dialogue tags and find Bella', async ({
  page,
}) => {
  const externalRequests: string[] = [];
  await page.route('http*://**', async (route) => {
    if (new URL(route.request().url()).hostname === '127.0.0.1') {
      await route.continue();
    } else {
      externalRequests.push(route.request().url());
      await route.abort();
    }
  });
  await page.goto('/library');
  const walkthrough = page.getByRole('region', { name: 'Getting started' });
  await expect(walkthrough.getByRole('heading', { name: 'Welcome to TTSNative' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Upload documents' }).first()).toBeEnabled();
  await walkthrough.getByRole('button', { name: 'Next' }).press('Enter');
  await expect(walkthrough.getByRole('heading', { name: 'Add a document' })).toBeVisible();
  await page.reload();
  await expect(walkthrough.getByRole('heading', { name: 'Add a document' })).toBeVisible();
  for (let step = 2; step < 8; step++) {
    await walkthrough.getByRole('button', { name: 'Next' }).click();
  }
  await walkthrough.getByRole('button', { name: 'Finish' }).click();
  await expect(walkthrough).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  await expect(walkthrough).toHaveCount(0);
  await pasteText(page, 'Bella kept listening.', "Bella's Story");

  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Help & Tutorials' })
    .click();
  await page.getByRole('searchbox', { name: 'Search help' }).fill('dialogue tags');
  await page.getByRole('link', { name: /Dialogue tags and custom speaker phrases/ }).click();
  await expect(page).toHaveURL(/\/help\/dialogue-tags\?q=dialogue\+tags$/);
  await expect(page.getByRole('region', { name: 'Example' })).toContainText('confides softly');
  expect(await seriousViolations(page)).toEqual([]);
  await page.getByRole('link', { name: 'Show me in the app' }).click();
  const guide = page.getByRole('group', { name: 'Dialogue recognition settings' });
  await expect(guide).toHaveAttribute('data-help-highlight', 'true');
  await page.getByRole('button', { name: 'Close guide' }).click();
  await expect(guide).not.toHaveAttribute('data-help-highlight', 'true');
  await expect(page).toHaveURL(/\/settings#dialogue$/);
  await expect(page.getByRole('link', { name: 'Learn about dialogue tags' })).toHaveAttribute(
    'href',
    '/help/dialogue-tags',
  );

  await page.getByRole('button', { name: 'Search TTSNative' }).click();
  const search = page.getByRole('dialog', { name: 'Search TTSNative' });
  await search
    .getByRole('combobox', { name: 'Search books, voices, settings and help' })
    .fill('Bella');
  await expect(
    search
      .getByRole('group', { name: 'Books and documents' })
      .getByRole('option', { name: /^Bella's Story/ }),
  ).toBeVisible();
  await search
    .getByRole('group', { name: 'Voices' })
    .getByRole('option', { name: /^Bella/ })
    .click();
  await expect(page).toHaveURL(/\/voices\?voice=/);
  await expect(page.getByRole('heading', { name: /^Bella/, level: 3 })).toBeVisible();
  expect(externalRequests).toEqual([]);
});

test('every Help spotlight resolves to a visible control or heading', async ({ page }) => {
  for (const id of Object.keys(GUIDE_TARGETS) as (keyof typeof GUIDE_TARGETS)[]) {
    await page.goto(guidePath(id));
    const target = page.locator('[data-help-highlight="true"]');
    await expect(target, id).toBeVisible();
    const actualLabel = (await target.getAttribute('aria-label')) ?? (await target.textContent());
    expect(actualLabel?.trim(), id).toBe(GUIDE_TARGETS[id].label);
  }
});

test('phone users can dismiss getting started and find Help again @mobile', async ({ page }) => {
  await page.goto('/library');
  const tour = page.getByRole('region', { name: 'Getting started' });
  await tour.getByRole('button', { name: 'Skip' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  await expect(tour).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Help' }).click();
  await page.getByRole('link', { name: 'Restart walkthrough' }).click();
  await expect(tour.getByRole('heading', { name: 'Welcome to TTSNative' })).toBeVisible();
});
