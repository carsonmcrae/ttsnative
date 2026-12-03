// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Check exact narration exclusions through the live reader and its server.
 * Scope: Desktop keyboard selection and restore, and selection controls in mobile emulation.
 * Does NOT belong: Auditory evaluation or document-format fidelity.
 */
import { expect, test, type Locator } from '@playwright/test';
import { pasteText } from './helpers';

const sentence = 'The book stayed on the shelf beside the other book.';

/** Builds a browser selection over the reader's actual inline nodes. */
async function chooseText(paragraph: Locator, start: number, end: number) {
  await paragraph.evaluate(
    (element, { start, end }) => {
      const range = document.createRange();
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let offset = 0;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const nextOffset = offset + (node.textContent?.length ?? 0);
        if (start >= offset && start < nextOffset) range.setStart(node, start - offset);
        if (end > offset && end <= nextOffset) {
          range.setEnd(node, end - offset);
          break;
        }
        offset = nextOffset;
      }
      const selection = document.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
    },
    { start, end },
  );
}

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
  const restore = page.getByRole('button', { name: 'Read aloud again for “book.” in sentence 1' });
  await expect(restore).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(marked).toHaveCount(0);
  await expect(paragraph).toBeFocused();
});

test('distinguishes repeated omissions and copies the original displayed sentence', async ({
  page,
}) => {
  const unicodeSentence = 'q\u0301 book stayed on the 📚 shelf beside the other book.';
  await pasteText(page, unicodeSentence, 'Repeated narration exclusions');
  const paragraph = page.getByRole('button', { name: unicodeSentence, exact: true });
  const ignore = page.getByRole('button', { name: 'Ignore in narration' });
  const saved = page.getByRole('status').filter({ hasText: 'Selection ignored in narration.' });
  const first = unicodeSentence.indexOf('book');
  const last = unicodeSentence.lastIndexOf('book');
  await chooseText(paragraph, first, first + 4);
  await ignore.click();
  const marked = paragraph.locator('[data-ignored-text]');
  await expect(marked).toHaveCount(1);
  await expect(saved).toBeAttached();
  await chooseText(paragraph, last, last + 4);
  await ignore.click();
  await expect(marked).toHaveCount(2);
  await expect(saved).toBeAttached();
  await expect(paragraph).toHaveAccessibleDescription(/Contains text ignored in narration/);
  await expect(paragraph).toHaveAccessibleName(unicodeSentence);

  await paragraph.focus();
  await chooseText(paragraph, 0, unicodeSentence.length);
  await page.keyboard.press('ControlOrMeta+c');
  await page.evaluate(() => {
    const clipboard = document.createElement('textarea');
    clipboard.setAttribute('aria-label', 'Clipboard check');
    document.body.append(clipboard);
    clipboard.focus();
  });
  const clipboard = page.getByRole('textbox', { name: 'Clipboard check' });
  await page.keyboard.press('ControlOrMeta+v');
  await expect(clipboard).toHaveValue(unicodeSentence);
  await clipboard.evaluate((element) => element.remove());

  const summary = page.getByText('Ignored text (2)');
  await summary.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('button', { name: /Read aloud again for “book”.*passage 1 of 2/i }),
  ).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('button', { name: /Read aloud again for “book”.*passage 2 of 2/i }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('status').filter({ hasText: 'Selection restored to narration.' }),
  ).toBeAttached();
  await expect(marked).toHaveCount(1);
  expect(await marked.evaluate((element) => element.previousSibling?.textContent)).toBe(
    unicodeSentence.slice(0, first),
  );
  await expect(paragraph).toBeFocused();
});

test('keeps the exact ignore and restore actions available on a phone @mobile', async ({
  page,
}) => {
  await pasteText(page, sentence, 'Phone narration exclusions');
  const paragraph = page.getByRole('button', { name: sentence, exact: true });
  const start = sentence.lastIndexOf('book');
  await chooseText(paragraph, start, start + 4);
  const ignore = page.getByRole('button', { name: 'Ignore in narration' });
  await expect(ignore).toBeInViewport();
  const bounds = await ignore.locator('..').boundingBox();
  const selection = await page.evaluate(() => {
    const { top, bottom } = document.getSelection()!.getRangeAt(0).getBoundingClientRect();
    return { top, bottom };
  });
  expect(
    bounds !== null && (bounds.y + bounds.height <= selection.top || bounds.y >= selection.bottom),
  ).toBe(true);
  await ignore.tap();
  const marked = paragraph.locator('[data-ignored-text]');
  await expect(marked).toHaveText('book');
  await expect(paragraph).toHaveText(sentence);
  expect(await marked.evaluate((element) => element.previousSibling?.textContent)).toBe(
    sentence.slice(0, start),
  );
  await page.getByText('Ignored text (1)').click();
  await page.getByRole('button', { name: 'Read aloud again for “book” in sentence 1' }).tap();
  await expect(marked).toHaveCount(0);
});
