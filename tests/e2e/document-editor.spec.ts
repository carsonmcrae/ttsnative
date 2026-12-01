// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise document revision, comments and exports against the real local server.
 * Scope: Synthetic text only, including attachment recovery and browser downloads.
 * Does NOT belong: Speech engine inference or native Windows print output.
 */
import { expect, test } from '@playwright/test';
import { pasteText } from './helpers';

test('revises a passage, preserves its source and shows detached private comments', async ({
  page,
}) => {
  const original = 'The lantern was grene. A boat passed in the distance.';
  const corrected = 'The lantern was green. A boat passed in the distance.';
  await pasteText(page, original, 'Document editing sample');
  const oldSentence = page.getByRole('button', { name: 'The lantern was grene.' });
  await expect(oldSentence).toBeVisible();
  await oldSentence.evaluate((sentence) => {
    const range = document.createRange();
    const text = sentence.firstChild!;
    range.setStart(text, 'The lantern was '.length);
    range.setEnd(text, 'The lantern was grene'.length);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  });
  await page.getByRole('button', { name: 'Add a comment' }).click();
  const add = page.getByRole('dialog', { name: 'Add a comment' });
  await expect(add.getByText('grene', { exact: true })).toBeVisible();
  await add.getByLabel('Comment', { exact: true }).fill('Check the lantern color.');
  await add.getByRole('button', { name: 'Save comment' }).click();
  const comments = page.getByRole('dialog', { name: 'Document comments' });
  await expect(comments.getByText('Check the lantern color.')).toBeVisible();
  await comments.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: 'View passage comment' })).toBeVisible();

  await page.getByRole('button', { name: 'Edit text' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit reading text' });
  await expect(edit.getByLabel('Reading text')).toHaveValue(original);
  await edit.getByLabel('Reading text').fill(corrected);
  await edit.getByRole('button', { name: 'Save edit' }).click();
  await expect(page.getByRole('button', { name: 'The lantern was green.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'View passage comment' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Comments (1)' }).click();
  await expect(comments.getByText(/Detached/)).toBeVisible();
  await comments.getByRole('button', { name: 'Edit comment' }).click();
  const editNote = page.getByRole('dialog', { name: 'Edit comment' });
  await editNote.getByLabel('Comment', { exact: true }).fill('Lantern color checked.');
  await editNote.getByRole('button', { name: 'Save comment' }).click();
  await expect(comments.getByText('Lantern color checked.')).toBeVisible();
  await comments.getByRole('checkbox', { name: 'Show comment indicators in the reader' }).click();
  await comments.getByRole('button', { name: 'Delete comment' }).click();
  await page
    .getByRole('dialog', { name: 'Delete this comment?' })
    .getByRole('button', { name: 'Delete comment' })
    .click();
  await expect(comments.getByText(/No comments yet/)).toBeVisible();
  await comments.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('button', { name: 'Edit history' }).click();
  const history = page.getByRole('dialog', { name: 'Edit history' });
  await history.getByText(/Edit · Version 1/).click();
  await expect(history.getByText('Before this change')).toBeVisible();
  await expect(history.getByText('After this change')).toBeVisible();
  await history.getByRole('button', { name: 'Undo edit' }).click();
  await expect(history.getByRole('button', { name: 'Redo edit' })).toBeVisible();
  await history.getByRole('button', { name: 'Redo edit' }).click();
  await expect(history.getByRole('button', { name: 'Undo edit' })).toBeVisible();
  await history.getByRole('button', { name: 'Close' }).click();

  await page.reload();
  await expect(page.getByRole('button', { name: 'The lantern was green.' })).toBeVisible();
  await page.getByRole('button', { name: 'Export document' }).click();
  const exportDialog = page.getByRole('dialog', { name: 'Export document' });
  await exportDialog.getByLabel('Format').selectOption('txt');
  const pendingDownload = page.waitForEvent('download');
  await exportDialog.getByRole('button', { name: 'Download' }).click();
  const download = await pendingDownload;
  expect(download.suggestedFilename()).toBe('Document editing sample.txt');
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) chunks.push(Buffer.from(chunk));
  expect(Buffer.concat(chunks).toString('utf8')).toContain(corrected);

  await exportDialog.getByLabel('Format').selectOption('pdf');
  await exportDialog.getByRole('button', { name: 'Preview PDF' }).click();
  const preview = page.getByRole('dialog', { name: 'Print preview' });
  await expect(preview.frameLocator('iframe').getByText(corrected, { exact: true })).toBeVisible();
  await expect(preview.getByRole('button', { name: 'Open print options' })).toBeEnabled();
  await preview.getByRole('button', { name: 'Back' }).click();

  await exportDialog.getByLabel('Format').selectOption('source');
  const pendingOriginal = page.waitForEvent('download');
  await exportDialog.getByRole('button', { name: 'Download' }).click();
  const source = await pendingOriginal;
  const originalBytes: Buffer[] = [];
  for await (const chunk of await source.createReadStream()) originalBytes.push(Buffer.from(chunk));
  expect(Buffer.concat(originalBytes).toString('utf8')).toBe(original);
});
