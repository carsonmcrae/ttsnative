// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify phone playback handoff with a suspended reader.
 * Scope: Native queue progress, remote controls, failure recovery and timer ownership.
 * Does NOT belong: Real audio, device-specific audio focus or purchasing.
 */

import { test, expect, button, notify, sent, type Page } from './device';

async function start(page: Page) {
  const toggle = page.getByRole('switch', { name: 'Background playback' });
  await expect(toggle).not.toBeChecked();
  await page.getByLabel('Title').fill('Private title');
  await page.getByLabel('Text', { exact: true }).fill('First. Two. Last!');
  await toggle.click();
  await page.getByLabel('Device voice').selectOption('local');
  await page.getByLabel('Speed').selectOption('1.25');
  await button(page, 'Read aloud').click();
  const request = (await sent(page)).at(-1);
  if (request?.action !== 'queue') throw Error('Missing native session');
  expect(request).toEqual({
    action: 'queue',
    voice: 'local',
    rate: 1.25,
    passages: ['First.', 'Two.', 'Last!'],
    index: 0,
    id: request.id,
    sleepMs: 0,
  });
  await notify(page, { event: 'position', id: request.id, index: 0, paused: false });
  return request.id;
}

test('Light hands off once, accepts remote skips and resumes on the current passage', async ({
  page,
}) => {
  const id = await start(page);
  const article = page.locator('article');
  await notify(page, { event: 'background' });
  expect((await sent(page)).at(-1)?.action).toBe('queue');
  await notify(page, { event: 'position', id, index: 1, paused: true });
  await notify(page, { event: 'foreground' });
  await expect(article).toHaveText('Two.');
  await button(page, 'Resume').click();
  expect((await sent(page)).at(-1)).toEqual({ action: 'transport', command: 'resume', id });
  await notify(page, { event: 'position', id, index: 1, paused: false });
  await button(page, 'Previous passage').click();
  expect((await sent(page)).at(-1)).toEqual({ action: 'transport', command: 'previous', id });
  await notify(page, { event: 'position', id, index: 0, paused: false });
  await button(page, 'Pause').click();
  expect((await sent(page)).at(-1)).toEqual({ action: 'transport', command: 'pause', id });
  await notify(page, { event: 'position', id, index: 0, paused: true });
  await button(page, 'Next passage').click();
  expect((await sent(page)).at(-1)).toEqual({ action: 'transport', command: 'next', id });
  await notify(page, { event: 'position', id, index: 1, paused: true });
  await expect(button(page, 'Resume')).toBeVisible();
  await button(page, 'Stop playback').click();
  await notify(page, { event: 'position', id, index: 2, paused: false });
  await expect(article).toHaveText('Two.');
  await expect(button(page, 'Read aloud')).toBeVisible();
  expect((await sent(page)).filter((r) => r.action === 'queue')).toHaveLength(1);
  await button(page, 'Read aloud').click();
  const restart = (await sent(page)).at(-1);
  if (restart?.action !== 'queue') throw Error('Expected restart');
  expect(restart.index).toBe(1);
  await notify(page, { event: 'interrupted', id });
  await notify(page, { event: 'done', id: restart.id });
  await expect(page.getByText('Finished reading.')).toBeVisible();
  await expect(article).toHaveText('Last!');
  await expect(button(page, 'Stop playback')).toHaveCount(0);
});

test('Pro sends a sleep deadline, preserves it when switching passages and saves remote progress', async ({
  page,
}) => {
  await page.clock.install();
  await notify(page, { event: 'store', store: { active: true, prices: {} } });
  const id = await start(page);
  await button(page, 'Save to library').click();
  await expect(page.getByText('Saved to this device.')).toBeVisible();
  await button(page, 'Read aloud').click();
  const second = (await sent(page)).at(-1);
  if (second?.action !== 'queue') throw Error('Expected saved book playback');
  await notify(page, { event: 'position', id: second.id, index: 0, paused: false });
  const sleep = page.getByLabel('Sleep timer');
  await sleep.selectOption('10');
  expect((await sent(page)).at(-1)).toEqual({ action: 'timer', id: second.id, sleepMs: 600000 });
  await notify(page, { event: 'slept', id });
  await page.clock.fastForward(60_000);
  await page.getByRole('slider', { name: 'Passage' }).press('ArrowRight');
  await button(page, 'Read aloud').click();
  const third = (await sent(page)).at(-1);
  if (third?.action !== 'queue') throw Error('Missing resumed book');
  expect(third.sleepMs).toBeGreaterThan(500000);
  expect(third.sleepMs).toBeLessThanOrEqual(540000);
  await notify(page, { event: 'background' });
  await page.clock.fastForward(550000);
  await notify(page, { event: 'foreground' });
  await notify(page, { event: 'slept', id: third.id, index: 2 });
  await expect(page.locator('article')).toHaveText('Last!');
  await expect(sleep).toHaveValue('0');
  await expect(page.getByText('Sleep timer finished.')).toBeVisible();
  await button(page, 'Library').click();
  await page.getByRole('button', { name: /Private title/ }).click();
  await expect(page.locator('article')).toHaveText('Last!');
});

test('Invalid, missing and late callbacks never hijack a new reading', async ({ page }) => {
  await page.clock.install();
  const id = await start(page);
  await notify(page, { event: 'position', id, index: 3, paused: false });
  await expect(page.getByRole('alert')).toContainText('PLAY');
  await button(page, 'Read aloud').click();
  await page.clock.fastForward(43000);
  await expect(page.getByRole('alert')).toContainText('background playback');
  await page.getByRole('switch').click();
  await button(page, 'Read aloud').click();
  expect((await sent(page)).at(-1)).toMatchObject({ action: 'speak', text: 'First.' });
  await notify(page, { event: 'error', id, code: 'PLAY' });
  await expect(page.getByRole('alert')).toHaveCount(0);
  await notify(page, { event: 'background' });
  await expect(button(page, 'Read aloud')).toBeVisible();
});

test('Oversized queues keep the original draft and foreground playback available', async ({
  page,
}) => {
  const toggle = page.getByRole('switch');
  await toggle.click();
  await page.getByLabel('Text', { exact: true }).fill('A. '.repeat(20001));
  await button(page, 'Read aloud').click();
  await expect(page.getByRole('alert')).toContainText('shorter excerpt');
  await toggle.click();
  await expect(toggle).toBeDisabled();
  await button(page, 'Read aloud').click();
  expect((await sent(page)).at(-1)).toMatchObject({ action: 'speak', text: 'A.' });
});

test('Switching to the lock screen while playing restarts only the current passage', async ({
  page,
}) => {
  await page.clock.install();
  await page.getByLabel('Text', { exact: true }).fill('One. Two.');
  await button(page, 'Read aloud').click();
  const first = (await sent(page)).at(-1);
  if (first?.action !== 'speak') throw Error('Missing foreground request');
  await notify(page, { event: 'done', id: first.id });
  const second = (await sent(page)).at(-1);
  if (second?.action !== 'speak') throw Error('Missing second passage');
  await notify(page, { event: 'started', id: second.id });
  await page.getByRole('switch').click();
  const queue = (await sent(page)).at(-1);
  if (queue?.action !== 'queue') throw Error('Missing queue');
  expect(queue.index).toBe(1);
  await notify(page, { event: 'background' });
  await page.clock.fastForward(60_000);
  await notify(page, { event: 'foreground' });
  await notify(page, { event: 'position', id: queue.id, index: 1, paused: false });
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(button(page, 'Stop playback')).toBeInViewport();
  await page.getByRole('switch').click();
  expect((await sent(page)).at(-1)).toMatchObject({ action: 'speak', text: 'Two.' });
  await notify(page, { event: 'interrupted', id: queue.id, index: 0 });
  await expect(page.locator('article')).toHaveText('Two.');
});
