// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the public guides in the website test suite.
 * Scope: Guide navigation, crawl metadata, practical workflows, and accessibility on a narrow screen.
 * Does NOT belong: The website server fixture or installed app tests.
 */
import { expect, test } from '@playwright/test';
import { seriousViolations } from './helpers';

export function guideTests(siteUrl: () => string) {
  test('public guides are linked, crawlable and fit a narrow screen', async ({ page }) => {
    const base = siteUrl();
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto(base + '/');
    await page.getByRole('banner').getByRole('link', { name: 'Guides', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Guides for local text-to-speech',
    );
    const guide = base + '/guides/character-voices/';
    await page.locator(`main a[href="${guide}"]`).click();
    await expect(page).toHaveURL(guide);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', guide);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/character|dialogue/i);
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
    const response = await page.request.get(guide);
    const html = await response.text();
    expect(response.ok()).toBeTruthy();
    expect(html).toContain('"@type": "TechArticle"');
    expect(html).toContain('How to get started');
    expect(html).toContain('Source and documentation on GitHub');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await page.getByRole('link', { name: 'All guides' }).click();
    await expect(page).toHaveURL(base + '/guides/');

    for (const [slug, workflow] of [
      ['offline-text-to-speech', 'Read an EPUB aloud and pick up where you left off'],
      ['pdf-accessibility', 'Check one difficult page before importing the whole PDF'],
      ['convert-epub-pdf-to-audiobook', 'Convert a PDF to MP3'],
    ] as const) {
      const url = `${base}/guides/${slug}/`;
      await page.locator(`main a[href="${url}"]`).click();
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', url);
      await expect(page.getByRole('heading', { name: workflow })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        390,
      );
      expect(await seriousViolations(page)).toEqual([]);
      await page.getByRole('link', { name: 'All guides' }).click();
    }
  });
}
