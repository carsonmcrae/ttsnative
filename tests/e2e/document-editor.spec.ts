// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise document revision, comments and exports against the real local server.
 * Scope: Synthetic text only, including attachment recovery, exports history, and browser downloads.
 * Does NOT belong: Speech engine inference or native Windows print output.
 */
import { expect, test } from '@playwright/test';
import { pasteText } from './helpers';

test('proofreads in place and exports the corrected reading text @cross-browser', async ({
  page,
}) => {
  await pasteText(page, 'We went home. We went home. The rain stopped.', 'Proofreading');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Proofread').click();
  await button('We went home.').nth(1).click();
  await page.getByLabel('Edit sentence 2').fill('We made tea.');
  await button('Save and replay').click();
  await expect(button('We made tea.')).toHaveAttribute('data-active', 'true');
  await button('Export edits').click();
  const dialog = page.getByRole('dialog', { name: 'Export document' });
  await dialog.getByLabel('Format').selectOption('txt');
  const pending = page.waitForEvent('download');
  await button('Download').click();
  const stream = await (await pending).createReadStream();
  const chunks: Buffer[] = [];
  for await (const part of stream) chunks.push(part);
  expect(Buffer.concat(chunks).toString('utf8').trim()).toBe(
    'Proofreading\n\nWe went home. We made tea. The rain stopped.',
  );
  await page.reload();
  await expect(button('Proofread')).toHaveAttribute('aria-pressed', 'false');
  await expect(button('We made tea.')).toBeVisible();
});

test('keeps Tab in reading text until Escape and saves the paragraph override @cross-browser', async ({
  page,
}) => {
  const text = 'Mara lit the lantern. Rain streaked the windows.';
  await pasteText(
    page,
    text + '\n\nAnother paragraph stayed unindented.',
    'Keyboard paragraph edit',
  );
  const dialog = page.getByRole('dialog', { name: 'Edit reading text' });
  const reading = dialog.getByLabel('Reading text');
  const indentation = dialog.getByRole('combobox', { name: 'Paragraph indentation' });
  const open = () => page.getByRole('button', { name: 'Edit text' }).click();
  await page.getByText('Reading settings', { exact: true }).click();
  const bookDefault = page.getByRole('checkbox', { name: 'Indent paragraphs' });
  await bookDefault.check();

  await open();
  await expect(indentation).toHaveValue('');
  await expect(reading).toHaveAccessibleDescription(
    /Tab indents the paragraph’s first line.*preserve the text.*Escape, then Tab/,
  );
  await expect(reading).not.toHaveCSS('text-indent', '0px');
  await reading.focus();
  await reading.evaluate((field: HTMLTextAreaElement) =>
    field.setSelectionRange(12, 22, 'backward'),
  );
  await page.keyboard.press('Tab');
  await expect(reading).toBeFocused();
  await expect(indentation).toHaveValue('indent');
  await expect(reading).not.toHaveCSS('text-indent', '0px');
  await expect(reading).toHaveValue(text);
  expect(
    await reading.evaluate((field: HTMLTextAreaElement) => [
      field.selectionStart,
      field.selectionEnd,
      field.selectionDirection,
    ]),
  ).toEqual([12, 22, 'backward']);

  await page.keyboard.press('Shift+Tab');
  await expect(indentation).toHaveValue('no-indent');
  await expect(reading).toHaveCSS('text-indent', '0px');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(indentation).toHaveValue('indent');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(indentation).toHaveValue('no-indent');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await expect(reading).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Save edit' })).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(dialog).toBeHidden();
  await bookDefault.uncheck();
  await page.reload();
  const paragraphs = page.locator('.reader-text p');
  await expect(paragraphs.first()).not.toHaveCSS('text-indent', '0px');
  await expect(paragraphs.nth(1)).toHaveCSS('text-indent', '0px');
  await open();
  await expect(indentation).toHaveValue('indent');
  await expect(reading).toHaveValue(text);

  await reading.focus();
  await reading.evaluate((field: HTMLTextAreaElement) =>
    field.setSelectionRange(field.value.length, field.value.length),
  );
  await page.keyboard.insertText(' Rain fell.');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.insertText(' The lamp flickered.');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(reading).toHaveValue(text + ' Rain fell.');
  await expect(indentation).toHaveValue('no-indent');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(indentation).toHaveValue('indent');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(reading).toHaveValue(text);
});

test('manual indentation overrides the book default on a small screen @mobile', async ({
  page,
}) => {
  const firstText = 'They carried the book upstairs and opened it by the window. '
    .repeat(16)
    .trim();
  await pasteText(page, firstText + '\n\nThe second paragraph is shorter.', 'Manual indentation');
  const book = page.url();
  const paragraphs = page.locator('.reader-text p');
  const first = paragraphs.first();
  const second = paragraphs.nth(1);
  const edit = page.getByRole('dialog', { name: 'Edit reading text' });
  const change = async (before: string, next: string) => {
    await page.getByRole('button', { name: 'Edit text' }).click();
    const indentation = edit.getByRole('combobox', { name: 'Paragraph indentation' });
    await expect(indentation).toHaveValue(before);
    await indentation.selectOption(next);
    await expect(edit.getByLabel('Reading text')).toHaveValue(firstText);
    await edit.getByRole('button', { name: 'Save edit' }).click();
    await expect(edit).toBeHidden();
  };

  await expect(first).toHaveCSS('text-indent', '0px');
  await change('', 'indent');
  await expect(first).not.toHaveCSS('text-indent', '0px');
  await expect(second).toHaveCSS('text-indent', '0px');
  expect(await first.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
    await first.evaluate((element) => element.clientWidth),
  );
  await page.getByText('Reading settings', { exact: true }).click();
  await page.getByRole('checkbox', { name: 'Indent paragraphs' }).check();
  await change('indent', 'no-indent');
  await page.reload();
  await expect(first).toHaveCSS('text-indent', '0px');
  await expect(second).not.toHaveCSS('text-indent', '0px');

  await pasteText(page, 'This other book uses the default.', 'Independent paragraph');
  await expect(first).toHaveCSS('text-indent', '0px');
  await page.goto(book);
  await expect(second).not.toHaveCSS('text-indent', '0px');
  await change('no-indent', '');
  await expect(first).not.toHaveCSS('text-indent', '0px');
});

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

  await exportDialog.getByLabel('Format').selectOption('html');
  const pendingHtml = page.waitForEvent('download');
  await exportDialog.getByRole('button', { name: 'Download' }).click();
  expect((await pendingHtml).suggestedFilename()).toBe('Document editing sample.html');

  await exportDialog.getByLabel('Format').selectOption('source');
  const pendingOriginal = page.waitForEvent('download');
  await exportDialog.getByRole('button', { name: 'Download' }).click();
  const source = await pendingOriginal;
  const originalBytes: Buffer[] = [];
  for await (const chunk of await source.createReadStream()) originalBytes.push(Buffer.from(chunk));
  expect(Buffer.concat(originalBytes).toString('utf8')).toBe(original);
  await expect(exportDialog.getByText('Download requested.')).toBeVisible();
  await page.keyboard.press('Escape');

  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Exports' })
    .click();
  await page.getByRole('link', { name: 'Documents', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Document downloads' })).toBeVisible();
  const entries = page.getByRole('article', { name: 'Document editing sample', exact: true });
  await expect(entries).toHaveCount(3);
  await expect(entries.getByText('Plain text (.txt)', { exact: true })).toBeVisible();
  await expect(entries.getByText('Original file', { exact: true })).toBeVisible();
  const search = page.getByRole('searchbox', { name: 'Search document downloads' });
  await search.fill('HTML');
  await expect(entries).toHaveCount(1);
  await expect(entries.getByText('HTML (.html)', { exact: true })).toBeVisible();
  await search.fill('Document editing sample');
  await expect(entries).toHaveCount(3);
  await entries.first().getByRole('link', { name: 'Open document' }).click();
  await expect(page.getByRole('button', { name: 'The lantern was green.' })).toBeVisible();
});
