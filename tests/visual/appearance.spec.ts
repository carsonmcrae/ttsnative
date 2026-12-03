// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Catch appearance regressions in representative full-page app scenes.
 * Scope: Palette, pattern, forced colors, editor paper, reading tools and active word styling.
 * Does NOT belong: Synthesis, cross-browser compatibility or manual screenshot collections.
 */
import { expect, test } from '@playwright/test';
import { play } from '../e2e/helpers';
import {
  importPassage,
  libraryFixture,
  openApp,
  passage,
  passageTitle,
  pinNarrationWord,
  prepareAppearance,
  settleAppearance,
  writingFixture,
} from './fixtures';

const settings = '/settings#appearance';
const pattern = (design: string) =>
  JSON.stringify({ design, intensity: 'subtle', spacing: 'standard' });

test('desktop Library keeps the patterned canvas behind the sidebar and audio dock', async ({
  page,
}) => {
  await prepareAppearance(page, {
    'ltts.theme': 'blush-pink',
    'ltts.backgroundDesign': pattern('dots'),
  });
  const book = await libraryFixture(page);
  await openApp(page, `/read/${book.id}`);
  const player = page.getByRole('region', { name: 'Audio player' });
  await expect(player).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Main', exact: true });
  await nav.getByRole('link', { name: 'Library', exact: true }).click();
  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: passageTitle, exact: true })).toBeVisible();
  await expect(main.getByRole('region', { name: 'Continue listening' })).toBeVisible();
  await expect(player.getByRole('link', { name: `Open ${passageTitle}` })).toBeVisible();
  await expect(main).not.toHaveCSS('background-image', 'none');
  await main.evaluate((pane) => pane.scrollTo(0, 0));
  await settleAppearance(page);
  // The selected sidebar row has one-step RGB rounding differences across Chromium hosts.
  await expect(page).toHaveScreenshot('desktop-library-pattern.png', { threshold: 0.004 });
});

test.describe('mobile Reader', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('highlights the same word every time in dark mode', async ({ page }) => {
    await prepareAppearance(page, {
      'ltts.theme': 'night',
      'ttsnative.player.size': '100',
    });
    await pinNarrationWord(page);
    const doc = await importPassage(page, passageTitle, passage);
    await openApp(page, `/read/${doc.id}`);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
    await play(page);
    const word = page.locator('[data-active-word="true"]');
    await expect(word).toHaveText('lantern');
    await expect(
      page
        .getByRole('region', { name: 'Audio player' })
        .getByRole('button', { name: 'Pause', exact: true }),
    ).toBeVisible();
    await word.scrollIntoViewIfNeeded();
    await settleAppearance(page);
    await expect(page).toHaveScreenshot('mobile-reader-dark-word.png');
  });
});

test('Paper Writing Desk gives the visual editor a clean manuscript page', async ({ page }) => {
  await prepareAppearance(page, { 'ltts.theme': 'paper' });
  const { id, title } = await writingFixture(page);
  await openApp(page, `/write/${id}`);
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  const chapter = page.getByRole('textbox', { name: 'Chapter text' });
  await expect(chapter).toContainText('The lantern burned steadily.');
  await expect(chapter).toBeInViewport();
  await settleAppearance(page);
  await expect(page).toHaveScreenshot('writing-desk-paper.png');
});

test('forced colors show both selection and keyboard focus on High contrast', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await prepareAppearance(page, { 'ltts.backgroundDesign': pattern('dots') });
  await openApp(page, settings);
  await expect(page.getByRole('main')).toHaveCSS('background-image', 'none');
  const contrast = page.getByRole('radiogroup', { name: 'Contrast', exact: true });
  const high = contrast.getByRole('radio', { name: 'High', exact: true });
  await high.press('Space');
  await expect(high).toBeChecked();
  await expect(high).toBeFocused();
  await expect(high.locator('.lucide-check')).toBeVisible();
  await expect(high.and(page.locator(':focus-visible'))).toBeVisible();
  await page.getByRole('main').evaluate((pane) => pane.scrollTo(0, 0));
  await expect(high).toBeInViewport();
  await settleAppearance(page);
  await expect(page).toHaveScreenshot('settings-forced-colors.png');
});

test('Immersive Reader shows its compact toolbar and reading zoom controls', async ({ page }) => {
  await prepareAppearance(page, {
    'ltts.theme': 'paper',
    'ltts.backgroundDesign': pattern('ruled'),
  });
  const doc = await importPassage(page, passageTitle, passage);
  await openApp(page, `/read/${doc.id}`);
  await page.getByRole('button', { name: 'Immersive reading mode', exact: true }).click();
  const immersive = page.locator('[data-immersive-reader]');
  await expect(immersive).toBeVisible();
  await immersive.getByRole('button', { name: 'Reading controls', exact: true }).click();
  const zoom = immersive.getByRole('group', { name: 'Reading zoom', exact: true });
  await expect(zoom.getByRole('button', { name: 'Reset reading zoom' })).toContainText('100%');
  await expect(immersive.getByRole('progressbar', { name: 'Listening progress' })).toBeVisible();
  await page.getByRole('main').evaluate((pane) => pane.scrollTo(0, 0));
  await settleAppearance(page);
  await expect(page).toHaveScreenshot('immersive-reader-toolbar.png');
});

test('Custom shows the Lavender base, Teal accent and geometric background', async ({ page }) => {
  await prepareAppearance(page, {
    'ltts.theme': 'custom',
    'ltts.theme.custom': JSON.stringify({ base: 'lavender', accent: 'teal' }),
    'ltts.backgroundDesign': pattern('geometric'),
  });
  await openApp(page, settings);
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-theme-base', 'lavender');
  await expect(root).toHaveAttribute('data-theme-accent', 'teal');
  await expect(root).toHaveAttribute('data-background-design', 'geometric');
  await expect(page.getByLabel('Base palette')).toHaveValue('lavender');
  await expect(page.getByLabel('Accent color')).toHaveValue('teal');
  await page.locator('summary').filter({ hasText: 'Background design' }).click();
  await expect(page.getByLabel('Background design', { exact: true })).toHaveValue('geometric');
  await page
    .getByRole('group', { name: 'Customize theme', exact: true })
    .evaluate((group) => group.scrollIntoView({ block: 'center' }));
  await settleAppearance(page);
  await expect(page).toHaveScreenshot('settings-custom-appearance.png');
});
