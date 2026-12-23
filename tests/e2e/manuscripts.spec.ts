// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify that a manuscript written in the desktop browser flow reaches real app storage.
 * Scope: Format, reorder, save and restore chapters, download representative formats, open a
 *   reading copy, and deliberately insert an assistant reply into a draft.
 * Does NOT belong: Model inference, document-format fidelity or storage corruption tests.
 */
import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { expectNarrationAudio, isSegmentAudio } from './helpers';

async function startManuscript(page: Page, title: string) {
  await page.getByRole('button', { name: 'New manuscript' }).click();
  const newDraft = page.getByRole('dialog', { name: 'New manuscript' });
  await newDraft.getByLabel('Title').fill(title);
  await newDraft.getByRole('button', { name: 'Create manuscript' }).click();
  await expect(page).toHaveURL(/\/write\/[0-9a-f]{32}$/);
}

async function download(page: Page, format: string) {
  await page.getByRole('button', { name: 'Download', exact: true }).click();
  await page.getByRole('button', { name: format, exact: true }).click();
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download file' }).click();
  return file;
}

async function queueWavExport(page: Page) {
  const player = page.getByRole('region', { name: 'Audio player' });
  await player.getByRole('button', { name: 'Export audio' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Export audio' });
  await dialog.getByLabel('Format').selectOption('wav');
  await dialog.getByRole('button', { name: 'Start export' }).click();
  return dialog.getByRole('link', { name: 'Download' });
}

test('indents with Tab in both editors and keeps the prose after reopening @cross-browser', async ({
  page,
}) => {
  const prose = 'Mara lit the lantern at dusk.';
  const reply = '“Did you see the other light?”';
  const original = `${prose}\n\n${reply}`;
  const indented = `\u2003${prose}\n\n\u2003${reply}`;
  await page.goto('/write');
  await startManuscript(page, 'The Lantern Switch');
  await page.getByRole('checkbox', { name: 'Autosave' }).uncheck();
  const chapter = page.getByRole('textbox', { name: 'Chapter text' });
  const source = page.getByRole('button', { name: 'Markdown source', exact: true });
  const visual = page.getByRole('button', { name: 'Visual editor', exact: true });
  await source.click();
  await expect(chapter).toHaveAccessibleDescription(/Escape, then Tab/);
  await chapter.fill(original);
  await chapter.press('ControlOrMeta+a');
  await page.keyboard.press('Tab');
  await expect(chapter).toBeFocused();
  await expect(chapter).toHaveValue(indented);
  expect(
    await chapter.evaluate((field: HTMLTextAreaElement) => [
      field.selectionStart,
      field.selectionEnd,
    ]),
  ).toEqual([1, indented.length]);
  await page.keyboard.press('Shift+Tab');
  await expect(chapter).toHaveValue(original);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(chapter).toHaveValue(indented);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(chapter).toHaveValue(original);

  await chapter.evaluate((field: HTMLTextAreaElement) => field.setSelectionRange(0, 0));
  await page.keyboard.press('Tab');
  await expect(chapter).toHaveValue(`\u2003${original}`);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+Tab');
  await expect(chapter).not.toBeFocused();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.')).toBeVisible();
  await page.reload();
  await source.click();
  await expect(chapter).toHaveValue(`\u2003${original}`);
  await visual.click();
  await expect(chapter).toHaveAttribute('contenteditable', 'true');
  await expect(chapter).toHaveAccessibleDescription(/Escape, then Tab/);
  const paragraphs = chapter.locator('p');
  expect(await paragraphs.first().textContent()).toBe(`\u2003${prose}`);

  await chapter.focus();
  await paragraphs.nth(1).evaluate((paragraph) => {
    const text = paragraph.firstChild!;
    document.getSelection()?.setBaseAndExtent(text, 9, text, 9);
  });
  await page.keyboard.press('Tab');
  await expect(chapter).toBeFocused();
  expect(await paragraphs.nth(1).textContent()).toBe(reply.slice(0, 9) + '\u2003' + reply.slice(9));
  await page.keyboard.press('Shift+Tab');
  expect(await paragraphs.nth(1).textContent()).toBe(reply);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await paragraphs.nth(1).textContent()).toBe(reply.slice(0, 9) + '\u2003' + reply.slice(9));
  await page.keyboard.press('ControlOrMeta+Shift+z');
  expect(await paragraphs.nth(1).textContent()).toBe(reply);

  // Home is a platform-dependent visual movement command. Set the intended paragraph boundary.
  await paragraphs.nth(1).evaluate((paragraph) => {
    document.getSelection()?.collapse(paragraph.firstChild!, 0);
  });
  await expect.poll(() => chapter.evaluate(() => window.getSelection()?.anchorOffset)).toBe(0);
  await page.keyboard.press('Tab');
  expect(await paragraphs.nth(1).textContent()).toBe(`\u2003${reply}`);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await expect(chapter).not.toBeFocused();
  await expect(page.getByText('Unsaved changes')).toBeVisible();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.')).toBeVisible();
  await page.reload();
  expect(await paragraphs.first().textContent()).toBe(`\u2003${prose}`);
  expect(await paragraphs.nth(1).textContent()).toBe(`\u2003${reply}`);
  await source.click();
  await expect(chapter).toHaveValue(indented);
  const markdown = await download(page, 'Markdown (.md)');
  expect(await readFile(await markdown.path(), 'utf8')).toContain(indented);

  await page.getByRole('button', { name: 'Open reading copy' }).click();
  const rendered = page.locator('.reader-text p');
  await expect(rendered.first()).not.toHaveCSS('text-indent', '0px');
  await expect(rendered.nth(1)).not.toHaveCSS('text-indent', '0px');
  await expect(rendered.first()).toHaveText(prose);
  await expect(rendered.nth(1)).toHaveText(reply);
});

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
  await expect(page.getByLabel('Chapter text')).toHaveText(
    'Evening rain settles over the harbour.',
  );

  const markdown = await download(page, 'Markdown (.md)');
  expect(markdown.suggestedFilename()).toBe(title + '.md');
  const text = await readFile(await markdown.path(), 'utf8');
  expect(text).toContain('Evening rain settles over the harbour.');
  expect(text.indexOf('Dusk')).toBeLessThan(text.indexOf('Rain taps the tin roof.'));

  const word = await download(page, 'Word (.docx)');
  expect(word.suggestedFilename()).toBe(title + '.docx');
  expect((await readFile(await word.path())).subarray(0, 2).toString('ascii')).toBe('PK');

  await page.getByRole('button', { name: 'Open reading copy' }).click();
  await expect(page).toHaveURL(/\/read\/[0-9a-f]{32}$/);
  await expect(
    page.locator('.reader-seg').filter({ hasText: 'Evening rain settles over the harbour.' }),
  ).toBeVisible();
});

test('writing workspace aligns the default editor and chapter title with the divider', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1800, height: 1000 });
  await page.goto('/write');
  await startManuscript(page, 'Workspace layout');
  await page.getByRole('button', { name: 'Open writing workspace' }).click();
  const title = page.getByRole('textbox', { name: 'Chapter title' });
  const divider = page.getByRole('group', { name: 'Chapter editor mode' });
  const chapter = page.getByRole('textbox', { name: 'Chapter text' });

  for (const width of [1800, 600]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const mode of ['Visual editor', 'Markdown source']) {
      await page.getByRole('button', { name: mode, exact: true }).click();
      const [titleBox, dividerBox, editorBox] = await Promise.all(
        [title, divider, chapter].map((element) => element.boundingBox()),
      );
      if (!titleBox || !dividerBox || !editorBox) throw new Error('Chapter layout is not visible');
      expect(Math.abs(titleBox.x - dividerBox.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(editorBox.x - dividerBox.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(editorBox.width - dividerBox.width)).toBeLessThanOrEqual(1);
    }
  }
});

test('Book Composer keeps one live draft across workspaces and separates its narration snapshot', async ({
  page,
}, testInfo) => {
  await page.goto('/write');
  await startManuscript(page, 'Field Notes at Low Tide');
  await page.getByRole('checkbox', { name: 'Autosave' }).uncheck();
  const chapter = page.getByRole('textbox', { name: 'Chapter text' });
  await page.getByRole('button', { name: 'Markdown source' }).click();
  await page.getByLabel('Chapter title').fill('Morning survey');
  await chapter.fill('A **lantern** marked the path. A heron circled the inlet.');
  await chapter.evaluate((field: HTMLTextAreaElement) => field.setSelectionRange(4, 11));
  await page.getByRole('button', { name: 'Open writing workspace' }).click();
  await expect(chapter).toHaveValue(/\*\*lantern\*\*/);
  expect(
    await chapter.evaluate((field: HTMLTextAreaElement) => [
      field.selectionStart,
      field.selectionEnd,
    ]),
  ).toEqual([4, 11]);
  await expect(page.getByText('Unsaved changes', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Add chapter' }).click();
  await page.getByLabel('Chapter title').fill('Evening survey');
  await chapter.fill('We carried a lantern back to camp.');
  await page.getByRole('button', { name: 'Move chapter up' }).click();
  const outline = page.getByRole('navigation', { name: 'Manuscript outline' });
  await expect(outline.getByRole('listitem').first()).toContainText('Evening survey');
  await page.getByRole('button', { name: 'Focus mode' }).click();
  await expect(outline).toHaveCount(0);
  await expect(chapter).toHaveText('We carried a lantern back to camp.');
  await page.getByRole('button', { name: 'Focus mode' }).click();

  await page.getByRole('button', { name: 'Find and replace' }).click();
  const find = page.getByRole('dialog', { name: 'Find and replace' });
  await find.getByLabel('Text to find').fill('lantern');
  await find.getByRole('button', { name: 'Find matches' }).click();
  await expect(find.getByRole('status')).toHaveText('2 matches');
  await page.screenshot({ path: testInfo.outputPath('composer-find.png') });
  await find.getByLabel('Replace with').fill('lamp');
  await find.getByRole('button', { name: 'Replace all matches' }).click();
  await page.getByRole('button', { name: 'Replace matches', exact: true }).click();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('book-composer.png') });

  const preview = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      /\/api\/manuscripts\/[^/]+\/read\?/.test(response.url()),
  );
  const narration = page.waitForResponse((response) => isSegmentAudio(response, 0));
  await page.getByRole('button', { name: 'Listen to saved chapter' }).click();
  expect((await preview).status()).toBe(201);
  expectNarrationAudio(await narration);
  await expect(page.getByRole('region', { name: 'Audio player' })).toBeVisible();
  await chapter.fill('We carried a lamp and a notebook back to camp.');
  await expect(page.getByText(/Your latest changes are newer than this preview/)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('composer-stale-preview.png') });
  await page.getByRole('button', { name: 'Return to Writing Desk' }).click();
  await expect(chapter).toContainText('lamp and a notebook');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Chapter title')).toHaveValue('Evening survey');
  await expect(chapter).toContainText('lamp and a notebook');
  const markdown = await download(page, 'Markdown (.md)');
  expect(await readFile(await markdown.path(), 'utf8')).toContain('A **lamp** marked the path.');

  await page.getByRole('button', { name: 'Open reading copy' }).click();
  await expect(page).toHaveURL(/\/read\/[0-9a-f]{32}$/);
  const downloadLink = await queueWavExport(page);
  const audioFile = page.waitForEvent('download', { timeout: 90_000 });
  await downloadLink.click({ timeout: 90_000 });
  const wav = await readFile(await (await audioFile).path());
  expect(wav.subarray(0, 4).toString('ascii')).toBe('RIFF');
  expect(wav.subarray(8, 12).toString('ascii')).toBe('WAVE');
});

test('protects the winning revision and holds another tab’s bulk edit as an unsaved draft', async ({
  page,
}) => {
  await page.goto('/write');
  await startManuscript(page, 'Notes from the West Pier');
  const original = page.getByRole('textbox', { name: 'Chapter text' });
  await original.fill('A lantern burned in the west window.');
  await expect(page.getByText('Unsaved changes', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Open writing workspace' }).click();
  await expect(original).toContainText('A lantern burned in the west window.');
  await expect(page.getByText('Draft saved.')).toBeVisible();

  const second = await page.context().newPage();
  try {
    await second.goto(page.url());
    const stale = second.getByRole('textbox', { name: 'Chapter text' });
    await expect(stale).toContainText('lantern');
    await second.getByRole('checkbox', { name: 'Autosave' }).uncheck();
    await second.getByRole('button', { name: 'Open writing workspace' }).click();
    await second.getByRole('button', { name: 'Find and replace' }).click();
    const find = second.getByRole('dialog', { name: 'Find and replace' });
    await find.getByLabel('Text to find').fill('lantern');
    await find.getByRole('button', { name: 'Find matches' }).click();
    await find.getByLabel('Replace with').fill('candle');
    await find.getByRole('button', { name: 'Replace all matches' }).click();
    await second.getByRole('button', { name: 'Replace matches', exact: true }).click();
    await expect(stale).toContainText('candle');

    await original.fill('The lantern went out before dawn.');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByText('Draft saved.')).toBeVisible();
    const staleSave = second.getByRole('button', { name: 'Save draft' });
    if (await staleSave.isEnabled()) await staleSave.click();
    await expect(second.getByText('This manuscript changed in another window')).toBeVisible();
    await expect(stale).toContainText('A candle burned in the west window.');
    await expect(staleSave).toBeDisabled();

    await expect(page.getByText('External backup current', { exact: false })).toBeVisible();
    await page.reload();
    await expect(original).toContainText('The lantern went out before dawn.');
  } finally {
    await second.close();
  }
});

test('deletes a draft in another tab while its independent reading copy is playing', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.Audio = new Proxy(window.Audio, {
      construct(target, args) {
        const media = Reflect.construct(target, args) as HTMLAudioElement;
        media.muted = true;
        return media;
      },
    });
  });
  const title = 'The Harbour Draft';
  const text =
    'The harbour master walked along the far pier as the tide came in, stopping at each berth to check the mooring lines before the wind picked up and the boats began to pull against their ropes.';
  await page.goto('/write');
  await startManuscript(page, title);
  const draft = new URL(page.url()).pathname;
  await page.getByRole('textbox', { name: 'Chapter text' }).fill(text);
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('External backup current', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Open reading copy' }).click();
  await expect(page).toHaveURL(/\/read\/[0-9a-f]{32}$/);
  const reader = new URL(page.url()).pathname;
  const manuscriptPath = `/api/manuscripts/${draft.split('/').at(-1)}`;
  const player = page.getByRole('region', { name: 'Audio player' });
  const downloadLink = await queueWavExport(page);
  await expect(downloadLink).toBeVisible({ timeout: 90_000 });
  const exportUrl = (await downloadLink.getAttribute('href'))!;
  const wav = await (await page.request.get(exportUrl)).body();
  expect(wav.subarray(0, 4).toString('ascii')).toBe('RIFF');
  await page.keyboard.press('Escape');

  const desk = await page.context().newPage();
  try {
    await desk.goto('/write');
    await desk.getByRole('button', { name: `Delete ${title}` }).click();
    const confirm = desk.getByRole('button', { name: 'Delete manuscript' });
    const narration = page.waitForResponse((response) => isSegmentAudio(response, 0));
    await player.getByRole('button', { name: 'Play', exact: true }).click();
    expectNarrationAudio(await narration);
    const pause = player.getByRole('button', { name: 'Pause', exact: true });
    await expect(pause).toBeVisible();
    const deletion = desk.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === manuscriptPath,
    );
    await confirm.click();
    expect((await deletion).status()).toBe(204);
    await expect(
      desk.getByRole('button', { name: `Delete ${title}`, includeHidden: true }),
    ).toHaveCount(0);
    expect((await page.request.get(manuscriptPath)).status()).toBe(404);
    await expect(page).toHaveURL(new RegExp(`${reader}$`));
    await expect(pause).toBeVisible();
    await pause.click();
    await expect(player.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
    expect(await (await page.request.get(exportUrl)).body()).toEqual(wav);

    await desk.goto('/settings#backup-recovery');
    const protection = desk.getByRole('region', { name: 'Manuscript protection' });
    await protection.getByRole('button', { name: 'Show folder backups' }).click();
    const snapshot = protection.getByRole('listitem').filter({ hasText: title }).first();
    await snapshot.getByRole('button', { name: 'Review recovery' }).click();
    await desk.getByRole('button', { name: 'Recover manuscript' }).click();
    await protection.getByRole('link', { name: `Open ${title}` }).click();
    await expect(desk.getByRole('textbox', { name: 'Chapter text' })).toContainText(text);
  } finally {
    await desk.close();
  }
});

test('edits visually, keeps source during mode switches, and restores earlier prose', async ({
  page,
}, testInfo) => {
  await page.goto('/write');
  await startManuscript(page, 'The Lantern Journal');
  const chapter = page.getByRole('textbox', { name: 'Chapter text' });
  await expect(chapter).toHaveAttribute('contenteditable', 'true');
  await chapter.fill('Mara lit a second lantern.');
  await chapter.press('ControlOrMeta+a');
  await page.getByRole('button', { name: 'Bold', exact: true }).click();
  await expect(chapter.locator('strong')).toHaveText('Mara lit a second lantern.');
  await page.screenshot({ path: testInfo.outputPath('visual-editor.png') });
  await page.getByRole('button', { name: 'Markdown source', exact: true }).click();
  await expect(chapter).toHaveValue('**Mara lit a second lantern.**');
  await page.screenshot({ path: testInfo.outputPath('markdown-source.png') });
  await page.getByRole('button', { name: 'Visual editor', exact: true }).click();
  await expect(chapter.locator('strong')).toHaveText('Mara lit a second lantern.');
  await expect(page.getByText('Draft saved.')).toBeVisible();

  await page.getByRole('button', { name: 'Markdown source', exact: true }).click();
  await chapter.fill('Mara shut the lantern’s shutter.');
  await expect(page.getByText('Draft saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Version history' }).click();
  const history = page.getByRole('dialog', { name: 'Version history' });
  await expect(history.getByText('**Mara lit a second lantern.**')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('version-history.png') });
  await history.getByRole('button', { name: 'Restore version 2' }).click();
  await page
    .getByRole('dialog', { name: 'Restore version 2?' })
    .getByRole('button', { name: 'Restore version', exact: true })
    .click();
  await expect(chapter).toHaveValue('**Mara lit a second lantern.**');
  await page.reload();
  await expect(chapter.locator('strong')).toHaveText('Mara lit a second lantern.');
});

test('offers unsaved browser edits after reload and keeps a durable copy when accepted', async ({
  page,
}, testInfo) => {
  await page.goto('/write');
  await startManuscript(page, 'A Passage Home');
  await page.getByRole('checkbox', { name: 'Autosave' }).uncheck();
  const chapter = page.getByRole('textbox', { name: 'Chapter text' });
  await chapter.fill('Fishing boats turned toward the harbour.');
  await expect(page.getByText('Unsaved changes')).toBeVisible();
  page.once('dialog', (dialog) => void dialog.accept());
  await page.reload();
  await expect(page.getByText('Unsaved draft available')).toBeVisible();
  await expect(chapter).not.toContainText('Fishing boats');
  await page.screenshot({ path: testInfo.outputPath('draft-recovery.png') });
  await page.getByRole('button', { name: 'Recover edits' }).click();
  await expect(chapter).toContainText('Fishing boats turned toward the harbour.');
  await expect(page.getByText('Draft saved.')).toBeVisible();
  await page.reload();
  await expect(chapter).toContainText('Fishing boats turned toward the harbour.');
  await expect(page.getByText('Unsaved draft available')).toHaveCount(0);
});

test('inserts the assistant reply only into an editable chapter and waits for Save', async ({
  page,
}) => {
  const reply = 'A second light appears in the window.';
  await page.route('**/api/local-assistant/settings', (route) =>
    route.fulfill({ json: { enabled: true } }),
  );
  await page.route('**/api/local-assistant/setup', (route) =>
    route.fulfill({
      json: {
        runtime: { provider: 'ollama', state: 'ready', models: [{ name: 'fixture:small' }] },
        verified: [{ provider: 'ollama', model: 'fixture:small', toolsVerified: false }],
        recommendations: [],
        installerUrl: 'https://ollama.com/download/windows',
      },
    }),
  );
  await page.route('**/api/local-assistant/chat/stream', (route) =>
    route.fulfill({
      contentType: 'application/x-ndjson',
      body: JSON.stringify({ type: 'result', reply: { content: reply } }) + '\n',
    }),
  );
  await page.goto('/write');
  await page.getByRole('button', { name: 'TTSNative Assistant', exact: true }).click();
  await page.getByRole('button', { name: 'Use a writing model' }).click();
  await expect(page.getByRole('combobox', { name: 'Writing model' })).toBeVisible();
  await page.getByLabel('Ask the assistant').fill('Suggest another line.');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText(reply)).toBeVisible();
  const insert = page.getByRole('button', { name: 'Insert reply in chapter' });
  await expect(insert).toHaveCount(0);

  await startManuscript(page, 'The Window');
  await page.getByRole('checkbox', { name: 'Autosave' }).uncheck();
  await page.getByRole('button', { name: 'Markdown source' }).click();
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
  await page.getByRole('button', { name: 'Markdown source' }).click();
  await expect(body).toHaveValue(edited);
});
