// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Test the bundled app without sending a document off device.
 * Scope: Native callbacks, entitlement changes, local persistence, error recovery and export.
 * Does NOT belong: Claiming a physical device or store transaction was tested.
 */

import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';
import type { Reply, Request } from '../src/native';
declare global {
  interface Window {
    sent: Request[];
  }
}
const home = 'https://reader.invalid/';
const notify = (page: Page, msg: Reply) => page.evaluate((r) => window.readerReply?.(r), msg);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const sent = (page: Page) => page.evaluate(() => window.sent);
test.beforeEach(async ({ page, browserName }) => {
  const unexpected: string[] = [];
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
    await route.fulfill({ path: path.resolve('apps/mobile/dist', name) });
  });
  await page.addInitScript((isApple) => {
    window.sent = [];
    function receive(raw: string) {
      const message: Request = JSON.parse(raw);
      window.sent.push(message);
      if (message.action === 'init') {
        window.readerReply?.({ event: 'voices', voices: [{ id: 'local', name: 'Local English' }] });
        window.readerReply?.({
          event: 'store',
          store: { active: false, prices: { monthly: '$3', annual: '$20' } },
        });
      }
    }
    if (isApple) window.webkit = { messageHandlers: { reader: { postMessage: receive } } };
    else window.ReaderDevice = { send: receive };
  }, browserName === 'webkit');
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
  await notify(page, { event: 'store', store: { active: true, prices: {} } });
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
test('Bad files can be retried without rendering imported markup', async ({ page }) => {
  const pick = button(page, 'Open TXT, Markdown or reader copy');
  await pick.click();
  await notify(page, { event: 'file', name: 'bad.json', text: '{}' });
  await expect(page.getByRole('alert')).toContainText('UTF-8');
  await pick.click();
  await notify(page, { event: 'file', name: 'chapter.txt', text: '<img src=x> Hello world' });
  await expect(page.locator('article')).toHaveText('<img src=x> Hello world');
  await expect(page.locator('img')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});
