// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise passage editing in both phone preview bundles.
 * Scope: Native bridge requests, independent copies and position recovery.
 * Does NOT belong: Device picker or audible speech certification.
 */
import { test, expect, button, notify, sent } from './device';

test('Light replays the corrected PDF passage, preserves page offsets and sends plain text', async ({
  page,
}) => {
  await page.getByRole('button', { name: /Open TXT/ }).click();
  await notify(page, {
    event: 'file',
    name: 'proof.pdf',
    pdf: true,
    text: 'Start.\n\nEnd.',
    pageOffsets: [0, -1, 8],
  });
  await button(page, 'Edit passage').click();
  await expect(button(page, 'Apply edit')).toBeDisabled();
  await page.getByLabel('Passage text').fill('Opening line.');
  await button(page, 'Apply and replay').click();
  expect((await sent(page)).at(-1)).toMatchObject({ action: 'speak', text: 'Opening line.' });
  await button(page, 'Next passage').click();
  await expect(page.getByText(/Page 3 of 3/)).toBeVisible();
  await button(page, 'Edit passage').click();
  await page.getByLabel('Passage text').fill('Abandoned');
  await button(page, 'Cancel').click();
  await button(page, 'Export plain text').click();
  expect((await sent(page)).at(-1)).toEqual({
    action: 'share',
    text: 'Opening line.\n\nEnd.',
    plainText: true,
  });
});

test('Pro saves a distinct edited book and moves later bookmarks by the UTF-16 change', async ({
  page,
}) => {
  await notify(page, { event: 'store', store: { active: true, prices: {} } });
  await page.getByLabel('Title', { exact: true }).fill('House');
  await page.getByLabel('Text', { exact: true }).fill('Here. Here. Last.');
  await button(page, 'Save to library').click();
  await button(page, 'Next passage').click();
  await button(page, 'Next passage').click();
  await button(page, 'Bookmark passage').click();
  await button(page, 'Previous passage').click();
  await button(page, 'Edit passage').click();
  await page.getByLabel('Passage text').fill('At home 🏠.');
  await button(page, 'Apply edit').click();
  await button(page, 'Export reader copy').click();
  const request = (await sent(page)).at(-1);
  if (request?.action !== 'share') throw Error('Missing copy');
  const revised = 'Here. At home 🏠. Last.';
  expect(JSON.parse(request.text)).toMatchObject({
    text: revised,
    cursor: 6,
    marks: [revised.indexOf('Last')],
  });
  await notify(page, { event: 'shared' });
  await button(page, 'Save to library').click();
  await expect(page.getByText('Saved to this device.')).toBeVisible();
  await page.reload();
  await button(page, 'Library').click();
  await expect(page.getByRole('button', { name: /House \(edited\)/ })).toBeVisible();
  await page.getByRole('button', { name: /House ·/ }).click();
  await expect(page.locator('article')).toHaveText('Here.');
});
