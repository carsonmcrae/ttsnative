// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Sound effects beside real narration, in real browsers.
 * Scope: A pasted story is analysed on request, the suggestion is accepted, effects are turned on,
 *   and while Kokoro narrates the first sentence the browser fetches the bundled sound at that
 *   moment and the narration still advances; after a reload the effect is kept and effects are off
 *   again; the panel has no serious accessibility violations; on a phone the Sounds tab is reached
 *   through the Contents dialog.
 *   A browser without Web Audio (Playwright's WebKit on Windows) must say so and turn effects off.
 * Does NOT belong: Detection rules or the panel's every state (unit tests).
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { pasteText, play, seriousViolations, waitForActiveSegment } from './helpers';

const STORY =
  'The ancient door slowly creaked open. A cold wind swept through the corridor. Nobody spoke. ' +
  'Somewhere beyond the castle walls, thunder rumbled. She waited.';

async function analyseChapter(panel: Locator) {
  await panel.getByRole('button', { name: 'Analyse this chapter' }).click();
  await expect(panel.getByRole('status')).toContainText('1 new suggestion');
}

/** Keep Firefox 159's affected ARIA reflection accesses in the page's JavaScript world. */
async function prepareFirefoxSuggestions(page: Page) {
  // Seed the same story through the app's real endpoint, then open a fresh reader document.
  const created = await page.request.post('/api/documents/text', {
    headers: { 'X-LTTS-Client': 'e2e' },
    data: { title: 'Sound suggestions accessibility', text: STORY },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { id: string };
  expect(id).toMatch(/^[a-f0-9]{32}$/);
  await page.goto('/read/' + id);
  await page.waitForFunction(() => {
    const tab = Array.from(document.querySelectorAll<HTMLButtonElement>('[role=tab]')).find(
      (button) => button.textContent.trim() === 'Sounds' && button.getClientRects().length > 0,
    );
    if (!tab) return false;
    tab.focus(); // Radix activates this tab on focus.
    return true;
  });
  await page.waitForFunction(() => {
    const buttons = document.querySelectorAll<HTMLButtonElement>(
      '[role=tabpanel][data-state=active] button',
    );
    const analyse = Array.from(buttons).find(
      (button) => button.textContent.trim() === 'Analyse this chapter' && !button.disabled,
    );
    if (!analyse) return false;
    analyse.click();
    return true;
  });
  await page.waitForFunction(() => {
    const panel = document.querySelector('[role=tabpanel][data-state=active]');
    return (
      panel?.querySelector('output')?.textContent.includes('1 new suggestion') &&
      panel.textContent.includes('A creaking door')
    );
  });
}

test.describe('sound effects', () => {
  test('suggests, plays beside the narration and is kept for next time @cross-browser', async ({
    page,
  }) => {
    await pasteText(page, STORY, 'Sounds e2e');
    await page.getByRole('tab', { name: 'Sounds' }).click();
    const panel = page.getByRole('tabpanel');
    const toggle = panel.getByRole('switch', { name: 'Sound effects' });
    await expect(toggle).not.toBeChecked();
    await analyseChapter(panel);
    await expect(panel.getByText('A creaking door')).toBeVisible();
    await panel
      .getByRole('button', {
        name: 'Accept the suggestion for “The ancient door slowly creaked open.”',
      })
      .click();
    await expect(panel.getByRole('region', { name: 'In this document' })).toBeVisible();
    await expect(page.locator('[data-index="0"][data-effect="true"]')).toBeVisible();
    await toggle.click();
    await expect(toggle).toBeChecked();
    if (await page.evaluate(() => typeof AudioContext !== 'undefined')) {
      const sound = page.waitForResponse((response) =>
        response.url().endsWith('/sfx/door-creak.mp3'),
      );
      await play(page);
      expect((await sound).status()).toBe(200);
    } else {
      // Playwright's WebKit on Windows has no Web Audio: the panel says so and effects turn off.
      await play(page);
      await expect(panel.getByRole('alert')).toContainText('aren’t available in this browser');
      await expect(toggle).not.toBeChecked();
    }
    await waitForActiveSegment(page, 1);
    await page.reload();
    await page.getByRole('tab', { name: 'Sounds' }).click();
    await expect(page.getByRole('tabpanel').getByText('A creaking door')).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Sound effects' })).not.toBeChecked();
  });

  test('the suggestions panel passes accessibility checks @cross-browser', async ({
    page,
    browserName,
  }) => {
    if (browserName === 'firefox') {
      // Playwright #44135 / Mozilla #2090055: role lookups in the utility world and axe in
      // the page world can crash Firefox 159 on the same document. Only the setup differs.
      await prepareFirefoxSuggestions(page);
    } else {
      await pasteText(page, STORY, 'Sound suggestions accessibility');
      await page.getByRole('tab', { name: 'Sounds' }).click();
      const panel = page.getByRole('tabpanel');
      await analyseChapter(panel);
      await expect(panel.getByText('A creaking door')).toBeVisible();
    }
    expect(await seriousViolations(page)).toEqual([]);
  });

  test('is reached through the Contents dialog on a phone @mobile', async ({ page }) => {
    await pasteText(page, STORY, 'Sounds on a phone');
    await page.getByRole('button', { name: 'Contents' }).click();
    const dialog = page.getByRole('dialog', { name: 'Contents' });
    await dialog.getByRole('tab', { name: 'Sounds' }).click();
    const panel = dialog.getByRole('tabpanel');
    await expect(panel.getByRole('switch', { name: 'Sound effects' })).not.toBeChecked();
    await analyseChapter(panel);
    expect(await seriousViolations(page)).toEqual([]);
  });
});
