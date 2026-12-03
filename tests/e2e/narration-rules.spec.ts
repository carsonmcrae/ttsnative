// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Check book narration rules in a phone-sized browser against the real document API.
 * Scope: Rule persistence and preview, and visual paragraph indentation on a longer passage.
 * Does NOT belong: Model pronunciation quality or native phone testing.
 */
import { expect, test } from '@playwright/test';
import { expectNarrationAudio, pasteText } from './helpers';

test('book rules and a long indented passage fit and survive reload @mobile', async ({ page }) => {
  const prose = 'Alex carried the open book upstairs and sat beside the window. '.repeat(26);
  await pasteText(page, `${prose.trim()}\n\n“Is that your book?”`, 'Rules on a small screen');
  await page.getByText('Reading settings', { exact: true }).click();
  const rules = page.getByRole('region', { name: 'Narration rules' });
  await rules.getByRole('button', { name: 'Add rule' }).click();
  const editor = page.getByRole('dialog', { name: 'Add narration rule' });
  await editor.getByLabel('Trigger').selectOption('paragraph');
  await editor.getByLabel('Extra pause (seconds)').fill('0.6');
  const WAV = page.waitForResponse((response) =>
    response.url().endsWith('/narration-rules/preview'),
  );
  await editor.getByRole('button', { name: 'Preview rule' }).click();
  expectNarrationAudio(await WAV);
  await editor.getByRole('button', { name: 'Save rule' }).click();
  await expect(rules.getByText('0.6 s extra pause · Active')).toBeVisible();

  await page.getByRole('checkbox', { name: 'Indent paragraphs' }).check();
  const paragraph = page.locator('.reader-text p').first();
  await expect(paragraph).not.toHaveCSS('text-indent', '0px');
  expect(await paragraph.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
    await paragraph.evaluate((element) => element.clientWidth),
  );

  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Indent paragraphs' })).toBeChecked();
  await expect(rules.getByText('0.6 s extra pause · Active')).toBeVisible();
  await rules.getByRole('button', { name: 'Disable Paragraph boundary rule' }).click();
  await expect(rules.getByText('0.6 s extra pause · Disabled')).toBeVisible();
  await expect(paragraph).not.toHaveCSS('text-indent', '0px');
});
