// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the bundled phone UI with simulated native replies.
 * Scope: Local-file and HTTPS asset isolation, traffic assertions and message capture.
 * Does NOT belong: Claiming that a physical device was exercised.
 */

import { test as base, expect, type Page } from '@playwright/test';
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
export const test = base.extend({
  page: async ({ page, browserName }, use) => {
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
          window.readerReply?.({
            event: 'voices',
            voices: [{ id: 'local', name: 'Local English' }],
          });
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
    await use(page);
    expect(unexpected).toEqual([]);
  },
});
export { button, expect, notify, sent, type Page };
