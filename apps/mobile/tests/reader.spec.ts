// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Test the bundled app without sending a document off device.
 * Scope: Native callbacks, entitlement changes, local persistence, error recovery and export.
 * Does NOT belong: Claiming a physical device or store transaction was tested.
 */

import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Reply, Request } from '../src/native';
declare global {
  interface Window {
    sent: (Request & { channel?: string })[];
  }
}
const android = 'https://reader.invalid/';
const notify = (page: Page, msg: Reply) => page.evaluate((r) => window.readerReply?.(r), msg);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const sent = (page: Page) => page.evaluate(() => window.sent);
test.beforeEach(async ({ page, browserName }) => {
  const unexpected: string[] = [];
  const apple = browserName === 'webkit';
  const home = apple ? pathToFileURL(path.resolve('apps/mobile/dist') + path.sep).href : android;
  page.on('pageerror', (error) => unexpected.push(error.message));
  await page.route('**/*', async (route) => {
    const name = route.request().url().slice(home.length);
    if (
      !route.request().url().startsWith(home) ||
      !['index.html', 'reader.css', 'reader.js'].includes(name)
    ) {
      unexpected.push(route.request().url());
      return route.abort();
    }
    if (apple) await route.continue();
    else await route.fulfill({ path: path.resolve('apps/mobile/dist', name) });
  });
  await page.addInitScript((isApple) => {
    window.sent = [];
    function receive(raw: string) {
      const message: Request = JSON.parse(raw);
      window.sent.push(message);
      if (message.action === 'init') {
        if (!isApple) {
          const { channel } = JSON.parse(raw);
          if (!/^[0-9a-f]{32}$/.test(channel)) throw Error('Missing Android channel');
          window.readerReply = (reply) => {
            const data = channel + ':' + JSON.stringify(reply);
            window.dispatchEvent(new MessageEvent('message', { data }));
          };
        }
        window.readerReply?.({ event: 'voices', voices: [{ id: 'local', name: 'Local English' }] });
        window.readerReply?.({
          event: 'store',
          store: { active: false, prices: { monthly: '$3', annual: '$20' } },
        });
      }
    }
    if (isApple) window.webkit = { messageHandlers: { reader: { postMessage: receive } } };
    else window.ReaderDevice = { send: receive };
  }, apple);
  await page.goto(home + 'index.html');
  await expect(page.getByRole('heading', { name: 'Simple TTS' })).toBeVisible();
  await expect(page.getByLabel('Device voice').locator('option')).toHaveCount(2);
  await page.exposeFunction('unexpectedRequests', () => unexpected);
});
test.afterEach(async ({ page }) => {
  expect(
    await page.evaluate(() =>
      (window as unknown as { unexpectedRequests: () => Promise<string[]> }).unexpectedRequests(),
    ),
  ).toEqual([]);
});
test('Light reads in order, handles stale completions and recovers after errors', async ({
  page,
}) => {
  await page.getByLabel('Text', { exact: true }).fill('First sentence. Second sentence!');
  await page.getByLabel('Device voice').selectOption('local');
  await page.getByLabel('Speed').selectOption('1.5');
  await button(page, 'Read aloud').click();
  const request = (await sent(page)).at(-1);
  expect(request).toMatchObject({
    action: 'speak',
    voice: 'local',
    rate: 1.5,
    text: 'First sentence.',
  });
  if (request?.action !== 'speak') throw Error('Missing speech request');
  await notify(page, { event: 'started', id: request.id });
  await notify(page, { event: 'done', id: request.id });
  await expect(page.locator('article')).toHaveText('Second sentence!');
  const second = (await sent(page)).at(-1);
  if (second?.action !== 'speak') throw Error('Missing second request');
  await notify(page, { event: 'done', id: request.id });
  await expect(button(page, 'Pause')).toBeVisible();
  await notify(page, { event: 'error', id: second.id, code: 'PLAY' });
  await expect(page.getByRole('alert')).toContainText('PLAY');
  await button(page, 'Read aloud').click();
  await button(page, 'Pause').click();
  await expect(button(page, 'Read aloud')).toBeVisible();
  expect((await sent(page)).some((r) => r.action === 'purchase')).toBe(false);
});
test('Pro can reach the last match, chapter and bookmark in a long reader copy', async ({
  page,
}) => {
  const text = Array.from(
    { length: 61 },
    (_, n) => '# Scene ' + (n + 1) + '\nLantern ' + (n + 1) + '.',
  ).join('\n');
  const marks = Array.from(text.matchAll(/Lantern/g), ({ index }) => index).reverse();
  await page.getByRole('button', { name: /Open TXT.*reader copy/ }).click();
  await notify(page, {
    event: 'file',
    name: 'test.json',
    text: JSON.stringify({
      format: 'ttsnative-reader/1',
      title: 'On stage',
      text,
      cursor: 0,
      marks,
    }),
  });
  const passage = page.locator('article');
  await expect(passage).toHaveText('# Scene 1');
  const browse = page.getByRole('region', { name: 'Browse book' });
  await expect(browse).toHaveCount(0);
  await notify(page, { event: 'store', store: { active: true, prices: {} } });
  const status = browse.getByRole('status');
  await expect(status).toHaveText('Chapters 1–20 of 61');
  await expect(button(page, 'Previous chapter')).toBeDisabled();
  await expect(button(page, 'Previous page')).toBeDisabled();
  await button(page, 'Next page').click();
  await expect(status).toHaveText('Chapters 21–40 of 61');
  await button(page, 'Previous page').click();
  await expect(status).toHaveText('Chapters 1–20 of 61');
  const number = page.getByLabel('Results page');
  async function lastPage() {
    await number.fill('4');
    await button(page, 'Go to page').click();
    await expect(button(page, 'Next page')).toBeDisabled();
    await expect(browse.getByRole('listitem')).toHaveCount(1);
  }
  await lastPage();
  await browse.getByRole('button', { name: /Scene 61/ }).click();
  await expect(passage).toBeFocused();
  await expect(passage).toHaveText('# Scene 61');
  await expect(button(page, 'Next chapter')).toBeDisabled();
  await button(page, 'Bookmarks').click();
  await expect(status).toHaveText('Bookmarks 1–20 of 61');
  await lastPage();
  await browse.getByRole('button', { name: /Lantern 61/ }).click();
  await expect(passage).toHaveText('Lantern 61.');
  const search = page.getByLabel('Find in book');
  await search.fill('LANTERN');
  await expect(status).toHaveText('Matches 1–20 of 61');
  await lastPage();
  await expect(status).toHaveText('Matches 61–61 of 61');
  await search.fill('missing');
  await expect(status).toHaveText('No matching passages.');
  await expect(number).toHaveCount(0);
  await button(page, 'Chapters').click();
  await expect(search).toHaveValue('');
  await expect(status).toHaveText('Chapters 1–20 of 61');
  await notify(page, { event: 'store', store: { active: false, prices: {} } });
  await expect(browse).toHaveCount(0);
  await expect(passage).toHaveText('Lantern 61.');
});

test('chapter skips keep active narration and manual matches pause at the chosen passage', async ({
  page,
}) => {
  await notify(page, { event: 'store', store: { active: true, prices: {} } });
  await page
    .getByLabel('Text', { exact: true })
    .fill('# One. A beginning\nFirst.\n## Two\nSecond.');
  await button(page, 'Read aloud').click();
  await button(page, 'Next chapter').click();
  await expect(page.locator('article')).toHaveText('## Two');
  expect((await sent(page)).at(-1)).toMatchObject({ action: 'speak', text: '## Two' });
  await button(page, 'Previous chapter').click();
  expect((await sent(page)).at(-1)).toMatchObject({ action: 'speak', text: '# One.' });
  await page.getByLabel('Find in book').fill('second');
  await page.getByRole('button', { name: /Passage 5.*Second/ }).click();
  await expect(page.locator('article')).toHaveText('Second.');
  await expect(button(page, 'Read aloud')).toBeVisible();
  expect((await sent(page)).at(-1)).toEqual({ action: 'stop' });
});

test('A payment request never unlocks Pro. A verified restore enables local books and exports survive expiry', async ({
  page,
}) => {
  await button(page, 'Settings').click();
  await page.getByRole('button', { name: /Monthly/ }).click();
  expect((await sent(page)).at(-1)).toEqual({ action: 'purchase', plan: 'monthly' });
  await notify(page, { event: 'cancelled' });
  await expect(page.getByText('Light', { exact: true })).toBeVisible();
  await button(page, 'Restore purchases').click();
  expect((await sent(page)).at(-1)).toEqual({ action: 'restore' });
  await notify(page, { event: 'store', store: { active: false, prices: {} } });
  await expect(button(page, 'Restore purchases')).toBeDisabled();
  await notify(page, { event: 'store', completed: 'restore', store: { active: true, prices: {} } });
  await button(page, 'Speak').click();
  await page.getByLabel('Title', { exact: true }).fill('City');
  await page.getByLabel('Text', { exact: true }).fill('First. Second.');
  await button(page, 'Save to library').click();
  await expect(page.getByText('Saved to this device.')).toBeVisible();
  await button(page, 'Next passage').click();
  await button(page, 'Bookmark passage').click();
  await expect(button(page, 'Remove bookmark')).toBeVisible();
  await page.reload();
  await button(page, 'Library').click();
  await page.getByRole('button', { name: /City/ }).click();
  await expect(page.locator('article')).toHaveText('Second.');
  await button(page, 'Export reader copy').click();
  const copy = (await sent(page)).at(-1);
  if (copy?.action !== 'share') throw Error('Missing export');
  expect(JSON.parse(copy.text)).toEqual({
    format: 'ttsnative-reader/1',
    title: 'City',
    text: 'First. Second.',
    cursor: 7,
    marks: [7],
  });
  await notify(page, { event: 'shared' });
  await button(page, 'Library').click();
  await button(page, 'Remove').click();
  await button(page, 'Cancel').click();
  await button(page, 'Remove').click();
  await button(page, 'Confirm removal').click();
  await expect(page.getByText(/Save a reading/)).toBeVisible();
});
test('Unrelated page messages cannot replace the draft', async ({ page }) => {
  const draft = page.getByRole('textbox', { name: 'Text', exact: true });
  await draft.fill('Keep this draft');
  await page.evaluate(() => {
    const channel = window.sent.find((msg) => msg.action === 'init')?.channel;
    const file = JSON.stringify({ event: 'file', name: 'elsewhere.txt', text: 'Different draft' });
    function post(data: unknown, origin = '') {
      window.dispatchEvent(new MessageEvent('message', { data, origin }));
    }
    post(file);
    post('previous:' + file);
    post(channel + ':' + file, 'https://elsewhere.invalid');
    post(channel + ':invalid');
    post(channel + ':null');
    post({ event: 'file' });
  });
  await expect(draft).toHaveValue('Keep this draft');
});
test('Bad files can be retried without rendering imported markup', async ({ page }) => {
  const pick = button(page, 'Open TXT, Markdown, PDF or reader copy');
  await pick.click();
  await notify(page, { event: 'file', name: 'bad.json', text: '{}' });
  await expect(page.getByRole('alert')).toContainText('UTF-8');
  await pick.click();
  await notify(page, { event: 'file', name: 'chapter.txt', text: '<img src=x> Hello world' });
  await expect(page.locator('article')).toHaveText('<img src=x> Hello world');
  await expect(page.locator('img')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

async function selectedFile(page: Page) {
  const request = (await sent(page)).at(-1);
  if (request?.action !== 'import' || !request.importId) throw Error('Missing import attempt');
  const importId = request.importId;
  await notify(page, { event: 'importing', importId });
  await expect(page.getByText('Reading file on this device…')).toBeVisible();
  return importId;
}

test('Light keeps the draft after a PDF rejection, retries, then keeps page numbers across scans and blanks', async ({
  page,
}) => {
  const text = page.getByRole('textbox', { name: 'Text', exact: true });
  const pick = button(page, 'Open TXT, Markdown, PDF or reader copy');
  const retry = button(page, 'Choose another file');
  await text.fill('Keep this draft.');
  await pick.click();
  for (const [code, hint] of [
    ['PDF_NO_TEXT', 'No pages were imported'],
    ['PDF_INVALID', 'fresh copy'],
    ['PDF_PROTECTED', 'protected'],
    ['PDF_UNAVAILABLE', 'Android 15'],
    ['PDF_TIMEOUT', 'too long'],
    ['FILE_LIMIT', '500 pages'],
  ] as const) {
    const importId = await selectedFile(page);
    await expect(pick).toBeDisabled();
    await expect(text).not.toBeEditable();
    await notify(page, { event: 'error', code, importId });
    await expect(page.getByRole('alert')).toContainText(hint);
    await expect(text).toHaveValue('Keep this draft.');
    await expect(text).toBeEditable();
    await retry.click();
  }
  const importId = await selectedFile(page);
  await notify(page, {
    event: 'file',
    importId,
    name: '',
    pdf: true,
    text: 'First page.\n\n<img src=x> Last page.',
    pageOffsets: [-1, 0, -1, 13, -1],
  });
  await expect(page.getByText(/temporary PDF text copy/)).toBeVisible();
  await expect(page.locator('article')).toHaveText('First page.');
  await expect(page.getByText(/Page 2 of 5/)).toBeVisible();
  await expect(page.getByText('Skipped 3 pages without readable text.')).toBeVisible();
  await button(page, 'Next passage').click();
  await expect(page.locator('article')).toHaveText('<img src=x> Last page.');
  await expect(page.getByText(/Page 4 of 5/)).toBeVisible();
  await button(page, 'Export reader copy').click();
  const exportCopy = (await sent(page)).at(-1);
  if (exportCopy?.action !== 'share') throw Error('Missing PDF reader copy');
  expect(JSON.parse(exportCopy.text)).toEqual({
    format: 'ttsnative-reader/1',
    title: 'First page.',
    text: 'First page.\n\n<img src=x> Last page.',
    cursor: 13,
    marks: [],
  });
  await notify(page, { event: 'shared' });
  await button(page, 'Previous passage').click();
  await expect(page.getByText(/Page 2 of 5/)).toBeVisible();
  await expect(page.locator('img')).toHaveCount(0);
  await button(page, 'Library').click();
  await expect(page.getByText(/Save a reading/)).toBeVisible();
});

test('a late PDF callback cannot replace a newer reading copy or end its loading state', async ({
  page,
}) => {
  await page.clock.install();
  await button(page, 'Open TXT, Markdown, PDF or reader copy').click();
  const first = await selectedFile(page);
  await page.clock.fastForward(61_000);
  await button(page, 'Choose another file').click();
  const second = await selectedFile(page);
  expect(first).not.toBe(second);
  await notify(page, {
    event: 'file',
    importId: first,
    name: '',
    pdf: true,
    pageOffsets: [0],
    text: 'Stale text.',
  });
  await expect(page.getByText('Reading file on this device…')).toBeVisible();
  await notify(page, {
    event: 'file',
    importId: second,
    name: '',
    pdf: true,
    pageOffsets: [0],
    text: 'New text.',
  });
  await notify(page, { event: 'error', code: 'PDF_INVALID', importId: first });
  await expect(page.locator('article')).toHaveText('New text.');
  await expect(page.getByText(/Page 1 of 1/)).toBeVisible();
  await expect(page.getByText(/Skipped/)).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a scan or a malformed PDF page map keeps the draft and lets the reader choose again', async ({
  page,
}) => {
  const draft = page.getByRole('textbox', { name: 'Text', exact: true });
  await draft.fill('My draft');
  await button(page, 'Open TXT, Markdown, PDF or reader copy').click();
  await notify(page, { event: 'error', code: 'PDF_NO_TEXT', importId: await selectedFile(page) });
  await expect(page.getByRole('alert')).toContainText('Use OCR on scans');
  await expect(draft).toHaveValue('My draft');
  for (const pageOffsets of [[-1, -1], [0, 0], [1], [0, 6], [0, 99]]) {
    await button(page, 'Choose another file').click();
    const importId = await selectedFile(page);
    await notify(page, {
      event: 'file',
      importId,
      name: '',
      pdf: true,
      pageOffsets,
      text: 'Wrong map',
    });
    await expect(page.getByRole('alert')).toContainText('Try a shorter text copy');
    await expect(draft).toHaveValue('My draft');
  }
});

test('A stalled voice times out, stops and can be restarted', async ({ page }) => {
  await page.clock.install();
  await page.getByLabel('Text', { exact: true }).fill('Try this voice again.');
  await button(page, 'Read aloud').click();
  await expect(page.getByText('Starting device speech…')).toBeVisible();
  await page.clock.fastForward(13000);
  await expect(page.getByRole('alert')).toContainText('Speech stopped');
  expect((await sent(page)).at(-1)).toEqual({ action: 'stop' });
  await button(page, 'Read aloud').click();
  await notify(page, { event: 'background' });
  await expect(button(page, 'Read aloud')).toBeVisible();
});
test('A foreground refresh cannot dismiss a file operation or sell an unsupported plan', async ({
  page,
}) => {
  const open = button(page, 'Open TXT, Markdown, PDF or reader copy');
  await open.click();
  await notify(page, { event: 'foreground' });
  await notify(page, {
    event: 'store',
    store: { active: false, supportsPurchases: false, prices: {} },
  });
  await expect(open).toBeDisabled();
  await notify(page, { event: 'cancelled' });
  await expect(open).toBeEnabled();
  await button(page, 'Settings').click();
  await expect(button(page, 'Restore purchases')).toHaveCount(0);
  await expect(page.getByText(/Plans are unavailable/)).toBeVisible();
});

test('A full library leaves the draft available for export and a safe retry', async ({ page }) => {
  await notify(page, { event: 'store', store: { active: true, prices: {} } });
  await page.getByLabel('Text', { exact: true }).fill('Save my passage.');
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () {
      IDBObjectStore.prototype.put = original;
      throw new DOMException('Out of storage', 'QuotaExceededError');
    };
  });
  await button(page, 'Save to library').click();
  await expect(page.getByRole('alert')).toContainText('Could not save');
  await expect(button(page, 'Bookmark passage')).toHaveCount(0);
  await button(page, 'Export reader copy').click();
  const message = (await sent(page)).at(-1);
  if (message?.action !== 'share') throw Error('Expected a reader copy');
  expect(JSON.parse(message.text).text).toEqual('Save my passage.');
  await notify(page, { event: 'shared' });
  await button(page, 'Save to library').click();
  await expect(button(page, 'Bookmark passage')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('The separate Pro test package shows no billing controls', async ({ page }) => {
  await notify(page, {
    event: 'store',
    store: { active: true, supportsPurchases: false, prices: {} },
  });
  await expect(page.getByText('Pro test', { exact: true })).toBeVisible();
  await button(page, 'Settings').click();
  await expect(page.getByText(/no charge/)).toBeVisible();
  await expect(button(page, 'Manage subscription')).toHaveCount(0);
  await expect(button(page, 'Restore purchases')).toHaveCount(0);
  await button(page, 'Speak').click();
  await page.getByLabel('Text', { exact: true }).fill('A book to try.');
  await button(page, 'Save to library').click();
  await expect(button(page, 'Bookmark passage')).toBeEnabled();
});

test('Play waits for a confirmed purchase and reports pending and acknowledgment retries', async ({
  page,
}) => {
  await button(page, 'Settings').click();
  await page.getByRole('button', { name: /Annual/ }).click();
  expect((await sent(page)).at(-1)).toEqual({ action: 'purchase', plan: 'annual' });
  await notify(page, {
    event: 'store',
    completed: 'purchase',
    store: { active: false, prices: {}, issue: 'PENDING' },
  });
  await expect(page.getByRole('alert')).toContainText('pending');
  await expect(page.getByText('Light', { exact: true })).toBeVisible();
  await button(page, 'Restore purchases').click();
  await notify(page, {
    event: 'store',
    completed: 'restore',
    store: { active: false, prices: {}, issue: 'VERIFY' },
  });
  await expect(page.getByRole('alert')).toContainText('Could not verify');
  await expect(button(page, 'Manage subscription')).toHaveCount(0);
  await notify(page, { event: 'store', store: { active: true, prices: {}, issue: 'ACK' } });
  await expect(page.getByRole('alert')).toContainText('refund');
  await button(page, 'Restore purchases').click();
  await notify(page, { event: 'store', completed: 'restore', store: { active: true, prices: {} } });
  await expect(page.getByRole('alert')).toHaveCount(0);
  await button(page, 'Manage subscription').click();
  expect((await sent(page)).at(-1)).toEqual({ action: 'manage' });
  await notify(page, { event: 'store', completed: 'manage', store: { active: true, prices: {} } });
  await expect(button(page, 'Manage subscription')).toBeEnabled();
});
