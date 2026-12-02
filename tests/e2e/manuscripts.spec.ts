// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify that a manuscript written in the desktop browser flow reaches real app storage.
 * Scope: Create and reorder chapters, reopen saved text, download both formats, open a reading
 *   copy, and deliberately insert an assistant reply into a draft.
 * Does NOT belong: Model inference, document-format fidelity or storage corruption tests.
 */
import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';

async function startManuscript(page: Page, title: string) {
  await page.getByRole('button', { name: 'New manuscript' }).click();
  const newDraft = page.getByRole('dialog', { name: 'New manuscript' });
  await newDraft.getByLabel('Title').fill(title);
  await newDraft.getByRole('button', { name: 'Create manuscript' }).click();
  await expect(page).toHaveURL(/\/write\/[0-9a-f]{32}$/);
}

test('writes, reloads, exports and opens a manuscript reading copy', async ({ page }) => {
  const title = 'Notes on a Rainy Evening';
  await page.goto('/write');
  await startManuscript(page, title);
  await page.getByLabel('Author (optional)').fill('A Test Author');
  await page.getByLabel('Chapter title').fill('Rain');
  await page.getByLabel('Chapter text').fill('Rain taps the tin roof.');
  await page.getByRole('button', { name: 'Add chapter' }).click();
  await page.getByLabel('Chapter title').fill('Dusk');
  await page.getByLabel('Chapter text').fill('Evening rain settles over the harbour.');
  await page.getByRole('button', { name: 'Move chapter up' }).click();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Author (optional)')).toHaveValue('A Test Author');
  await expect(page.getByLabel('Chapter title')).toHaveValue('Dusk');
  await expect(page.getByLabel('Chapter text')).toHaveValue(
    'Evening rain settles over the harbour.',
  );

  const [markdown] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download Markdown' }).click(),
  ]);
  expect(markdown.suggestedFilename()).toBe(title + '.md');
  const text = await readFile(await markdown.path(), 'utf8');
  expect(text).toContain('Evening rain settles over the harbour.');
  expect(text.indexOf('Dusk')).toBeLessThan(text.indexOf('Rain taps the tin roof.'));

  const [word] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download Word' }).click(),
  ]);
  expect(word.suggestedFilename()).toBe(title + '.docx');
  expect((await readFile(await word.path())).subarray(0, 2).toString('ascii')).toBe('PK');

  await page.getByRole('button', { name: 'Open reading copy' }).click();
  await expect(page).toHaveURL(/\/read\/[0-9a-f]{32}$/);
  await expect(
    page.locator('.reader-seg').filter({ hasText: 'Evening rain settles over the harbour.' }),
  ).toBeVisible();
});

test('inserts the assistant reply only into an editable chapter and waits for Save', async ({
  page,
}) => {
  const reply = 'A second light appears in the window.';
  await page.route('**/api/local-assistant/settings', (route) =>
    route.fulfill({ json: { enabled: true } }),
  );
  await page.route('**/api/local-assistant/models', (route) =>
    route.fulfill({ json: { models: ['fixture:small'] } }),
  );
  await page.route('**/api/local-assistant/chat', (route) =>
    route.fulfill({ json: { content: reply } }),
  );
  await page.goto('/write');
  await page.getByRole('button', { name: 'Writing assistant', exact: true }).click();
  await page.getByLabel('Ask the assistant').fill('Suggest another line.');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText(reply)).toBeVisible();
  const insert = page.getByRole('button', { name: 'Insert reply in chapter' });
  await expect(insert).toHaveCount(0);

  await startManuscript(page, 'The Window');
  const body = page.getByLabel('Chapter text');
  await body.fill('The first light fades.');
  await expect(insert).toHaveAccessibleDescription('Appends to Chapter 1.');
  await expect(body).toHaveValue('The first light fades.');
  await insert.click();
  const edited = 'The first light fades.\n\n' + reply;
  await expect(body).toHaveValue(edited);
  await expect(page.getByText(/Unsaved changes/)).toBeVisible();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.')).toBeVisible();
  await page.reload();
  await expect(body).toHaveValue(edited);
});
