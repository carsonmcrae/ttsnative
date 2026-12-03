// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Check book narration rules in a phone-sized browser against the real document API.
 * Scope: Rule persistence and preview, and visual paragraph indentation on a longer passage.
 * Does NOT belong: Model pronunciation quality or native phone testing.
 */
import { expect, type Page, test } from '@playwright/test';
import { expectNarrationAudio, pasteText } from './helpers';

async function addRule(page: Page) {
  await page.getByText('Reading settings', { exact: true }).click();
  const rules = page.getByRole('region', { name: 'Narration rules' });
  await rules.getByRole('button', { name: 'Add rule' }).click();
  return { rules, editor: page.getByRole('dialog', { name: 'Add narration rule' }) };
}

test('book rules and a long indented passage fit and survive reload @mobile', async ({ page }) => {
  const prose = 'Alex carried the open book upstairs and sat beside the window. '.repeat(26);
  await pasteText(page, `${prose.trim()}\n\n“Is that your book?”`, 'Rules on a small screen');
  const { rules, editor } = await addRule(page);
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

test('word emphasis previews and survives reopening the book @mobile', async ({
  page,
  request,
}) => {
  const uploaded = await request.post('/api/documents/upload', {
    headers: { 'X-LTTS-Client': 'web' },
    params: { filename: 'Marked words.md' },
    data: 'Could you bring the *blue book* back tomorrow?',
  });
  await expect(uploaded).toBeOK();
  const book = (await uploaded.json()) as { id: string };
  await page.goto(`/read/${book.id}`);
  const { rules, editor } = await addRule(page);
  await editor.getByLabel('Trigger').selectOption('italic');
  await editor.getByLabel('Speaking pace (×)').fill('1');
  await editor.getByLabel('Emphasis').selectOption('moderate');

  const previews = [];
  for (const name of ['Preview ordinary', 'Preview rule']) {
    const audio = page.waitForResponse((response) =>
      response.url().endsWith('/narration-rules/preview'),
    );
    await editor.getByRole('button', { name }).click();
    const response = await audio;
    expectNarrationAudio(response);
    const audioUrl = response.headers()['x-audio-url'];
    expect(audioUrl).toMatch(/^\/api\/audio\//);
    previews.push(audioUrl);
  }
  expect(previews[0]).not.toBe(previews[1]);
  await editor.getByRole('button', { name: 'Save rule' }).click();
  await expect(rules.getByText('1× pace · Moderate emphasis · Active')).toBeVisible();
  await page.reload();
  await rules.getByRole('button', { name: 'Edit Italic text rule' }).click();
  const saved = page.getByRole('dialog', { name: 'Edit narration rule' });
  await expect(saved.getByLabel('Emphasis')).toHaveValue('moderate');
  await expect(saved.getByLabel('Speaking pace (×)')).toHaveValue('1');
});
