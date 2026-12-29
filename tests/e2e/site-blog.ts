// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the public blog in the website test suite.
 * Scope: Article links, filtering, date order, paging, covers and crawl metadata.
 * Does NOT belong: The website server fixture or installed app tests.
 */
import { expect, test } from '@playwright/test';

export function blogTests(siteUrl: () => string) {
  test('the blog leads to a crawlable article and back to the browser reader', async ({ page }) => {
    const BASE = siteUrl();
    const article = `${BASE}/blog/listen-to-documents-offline/`;
    await page.goto(`${BASE}/`);
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Blog' })
      .click();
    await expect(page.getByRole('heading', { name: 'Blog', level: 1 })).toBeVisible();
    await page.getByLabel('Search articles').fill('documents aloud');
    await page
      .getByRole('link', { name: 'Why I built TTSNative to read documents aloud', exact: true })
      .click();
    await expect(page).toHaveURL(article);
    await expect(
      page.getByRole('heading', {
        name: 'Why I built TTSNative to read documents aloud',
        level: 1,
      }),
    ).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', article);
    const markup = await page.locator('script[type="application/ld+json"]').textContent();
    expect(markup).toContain('"@type": "BlogPosting"');
    const sitemap = await page.request.get(`${BASE}/sitemap.xml`);
    const urls = await sitemap.text();
    expect(urls).toContain(`<loc>${BASE}/blog/</loc>`);
    expect(urls).toContain(`<loc>${article}</loc>`);
    await page.getByRole('link', { name: 'Open the browser reader' }).click();
    await expect(page).toHaveURL(`${BASE}/#try`);
    await expect(page.getByRole('region', { name: 'Browser reader' })).toBeVisible();
  });

  test('the blog sorts and searches its article cards', async ({ page }) => {
    const BASE = siteUrl();
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto(BASE + '/blog/');
    const cards = page.locator('.post-card');
    const source = await (await page.request.get(BASE + '/blog/')).text();
    const staticCards = source.match(/<article class="post-card">[\s\S]*?<\/article>/g) ?? [];
    expect(staticCards.length).toBeGreaterThanOrEqual(4);
    for (const card of staticCards) expect(card).toContain('Read the article');
    await expect(cards).toHaveCount(Math.min(staticCards.length, 10));
    await expect(page.getByRole('navigation', { name: 'Article pages' })).toBeHidden();
    const dates = await cards
      .locator('time')
      .evaluateAll((items) => items.map((item) => Date.parse(item.getAttribute('datetime') ?? '')));
    expect(dates).toHaveLength(Math.min(staticCards.length, 10));
    expect(dates.every(Number.isFinite)).toBe(true);
    expect(dates).toEqual([...dates].sort((a, b) => b - a));
    const dialogue = cards.filter({ hasText: 'Do your characters sound too alike?' });
    await expect(dialogue).toContainText('December 29, 2026');
    await expect(cards.filter({ hasText: 'Read your draft aloud' })).toContainText(
      'December 3, 2026',
    );
    await expect(
      cards
        .filter({ hasText: 'How I use TTSNative' })
        .getByRole('link', { name: /^Read the article/ }),
    ).toHaveAttribute('href', 'tts-for-writers/');
    await dialogue.getByRole('link', { name: /^Read the article/ }).click();
    await expect(page).toHaveURL(BASE + '/blog/proofread-dialogue-aloud/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Do your characters sound too alike? Read the scene aloud',
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await page.goto(BASE + '/blog/');
    await page.getByLabel('Sort by date').selectOption('oldest');
    await expect(cards.first()).toContainText('December 1, 2026');
    await page.getByLabel('Search articles').fill('proofread listening');
    await expect(cards).toHaveCount(1);
    await expect(page.getByRole('navigation', { name: 'Article pages' })).toBeHidden();
    await expect(cards.first().locator(':scope > img')).toHaveJSProperty('naturalWidth', 900);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    const article = BASE + '/blog/read-your-writing-aloud/';
    await cards
      .first()
      .getByRole('link', { name: /^Read the article/ })
      .click();
    await expect(page).toHaveURL(article);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', article);
    const markup = await page.locator('script[type="application/ld+json"]').textContent();
    expect(markup).toContain(article + 'cover.webp');
    const sitemap = await page.request.get(BASE + '/sitemap.xml');
    expect(await sitemap.text()).toContain('<loc>' + article + '</loc>');
    await page.goto(BASE + '/blog/');
    await page.getByLabel('Search articles').fill('no-match-here');
    await expect(page.getByRole('status')).toHaveText('No articles match your search.');
  });
  test('the blog shows ten posts per page', async ({ page }) => {
    const url = siteUrl() + '/blog/';
    await page.route(url, async (route) => {
      const response = await route.fetch();
      const html = await response.text();
      const cards = html.match(/<article class="post-card">[\s\S]*?<\/article>/g) ?? [];
      const [firstCard] = cards;
      if (!firstCard) throw new Error('The pagination fixture needs a published article.');
      const extra = firstCard.repeat(Math.max(0, 11 - cards.length));
      await route.fulfill({ response, body: html.replace(firstCard, firstCard + extra) });
    });
    await page.goto(url);
    await expect(page.locator('.post-card')).toHaveCount(10);
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText(/Page 2 of/)).toBeVisible();
    await page.getByLabel('Sort by date').selectOption('oldest');
    await expect(page.getByText(/Page 1 of/)).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByLabel('Search articles').fill('documents aloud');
    await expect(page.getByRole('navigation', { name: 'Article pages' })).toBeHidden();
    await expect(page.locator('.post-card')).toHaveCount(1);
  });
}
