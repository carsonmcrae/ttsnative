// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Check exact narration exclusions through the live reader and its server.
 * Scope: Desktop keyboard selection and restore, and selection controls in mobile emulation.
 * Does NOT belong: Auditory evaluation or document-format fidelity.
 */
import { expect, test } from '@playwright/test';
import { pasteText } from './helpers';

const sentence = 'The book stayed on the shelf beside the other book.';

test('excludes and restores only the last word through keyboard controls', async ({ page }) => {
  await pasteText(page, sentence, 'Keyboard narration exclusions');
  const paragraph = page.getByRole('button', { name: sentence, exact: true });
  await paragraph.focus();
  for (let remaining = 'book.'.length; remaining > 0; remaining -= 1) {
    await page.keyboard.press('Shift+ArrowLeft');
  }
  expect(await page.evaluate(() => document.getSelection()?.toString())).toBe('book.');
  const ignore = page.getByRole('button', { name: 'Ignore in narration' });
  await expect(ignore).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(ignore).toBeFocused();
  await page.keyboard.press('Enter');

  const marked = paragraph.locator('[data-ignored-text]');
  await expect(marked).toHaveText('book.');
  await expect(paragraph).toHaveText(sentence);
  await page.reload();
  await expect(marked).toHaveText('book.');
  await page.getByText('Ignored text (1)').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  const restore = page.getByRole('button', { name: 'Read “book.” aloud again in sentence 1' });
  await expect(restore).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(marked).toHaveCount(0);
  await expect(paragraph).toBeFocused();
});

test('keeps the exact ignore and restore actions available on a phone @mobile', async ({
  page,
}) => {
  await pasteText(page, sentence, 'Phone narration exclusions');
  const paragraph = page.getByRole('button', { name: sentence, exact: true });
  await paragraph.evaluate((element) => {
    const node = element.firstChild!;
    const start = node.textContent!.lastIndexOf('book');
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, start + 4);
    const selection = document.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  });
  const ignore = page.getByRole('button', { name: 'Ignore in narration' });
  await expect(ignore).toBeInViewport();
  await ignore.tap();
  const marked = paragraph.locator('[data-ignored-text]');
  await expect(marked).toHaveText('book');
  await expect(paragraph).toHaveText(sentence);
  const start = sentence.lastIndexOf('book');
  expect(await marked.evaluate((element) => element.previousSibling?.textContent)).toBe(
    sentence.slice(0, start),
  );
  await page.getByText('Ignored text (1)').click();
  await page.getByRole('button', { name: 'Read “book” aloud again in sentence 1' }).tap();
  await expect(marked).toHaveCount(0);
});
