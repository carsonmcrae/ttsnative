// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Record the real TTSNative dialogue-tag walkthrough, including the generated speech.
 * Scope: A dedicated local preview with synthetic data, actual UI interactions and compact captions.
 * Does NOT belong: Interactive QA or modifying an active user library.
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { repoRoot } from '../lib/paths.mjs';
import { assemble } from './demo-assemble.mjs';
import { captureMedia } from './demo-capture.mjs';

const base = 'http://127.0.0.1:8816';
const headers = { 'X-LTTS-Client': 'web', 'Content-Type': 'application/json' };
const title = 'The Lantern Gate';
const line = '“Open the gate,” Mira signals softly.';
const text = ['The lantern was almost out.', line, '“I’m right behind you,” Jonah replies.'].join(
  '\n\n',
);

async function checkPreview() {
  const system = /** @type {{storage?: {dataDir?: string}}} */ (await request('/api/system'));
  if (
    !String(system.storage?.dataDir).replaceAll('\\', '/').endsWith('/.tools/guide-capture-data')
  ) {
    throw new Error(
      'Start the dedicated guide preview with .tools/guide-capture-data on port 8816.',
    );
  }
}

/** @param {string} endpoint @param {RequestInit} [options] */
async function request(endpoint, options) {
  const response = await fetch(base + endpoint, { ...options, headers });
  if (!response.ok) throw new Error(endpoint + ' → ' + response.status);
  return response.json();
}

/** @param {import('@playwright/test').Page} page @param {string} reader */
async function review(page, reader) {
  await page.goto(reader);
  await page.getByRole('button', { name: 'Voices & effects', exact: true }).click();
  await page.getByRole('button', { name: 'Review dialogue', exact: true }).click();
  return page
    .getByRole('region', { name: 'Review dialogue' })
    .getByRole('listitem')
    .filter({ has: page.getByRole('blockquote').getByText(line, { exact: true }) })
    .first();
}

/** @param {string} src */
async function clip(src) {
  if (src.startsWith('data:')) return Buffer.from(src.slice(src.indexOf(',') + 1), 'base64');
  const url = new URL(src);
  if (url.origin !== base || !url.pathname.startsWith('/api/'))
    throw new Error('Unexpected media URL');
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error('Audio capture failed: ' + response.status);
  return Buffer.from(await response.arrayBuffer());
}

async function record() {
  await checkPreview();
  const tags = /** @type {{tags: string[]}} */ (await request('/api/preferences/dialogue'));
  if (tags.tags.includes('signals softly')) {
    await request('/api/preferences/dialogue', {
      method: 'PATCH',
      body: JSON.stringify({ action: 'remove', tag: 'signals softly' }),
    });
  }
  const manuscript = /** @type {{id: string}} */ (
    await request('/api/documents/text', {
      method: 'POST',
      body: JSON.stringify({ title, text }),
    })
  );
  const reader = base + '/read/' + manuscript.id;
  const tmp = path.join(repoRoot, '.tools', 'guide-recordings');
  mkdirSync(tmp, { recursive: true });
  const work = mkdtempSync(path.join(tmp, 'dialogue-'));
  const browser = await chromium.launch({
    ...(process.env.LTTS_GUIDE_BROWSER ? { executablePath: process.env.LTTS_GUIDE_BROWSER } : {}),
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
  try {
    const viewport = { width: 1120, height: 630 };
    const context = await browser.newContext({ viewport, colorScheme: 'dark' });
    let previewStarted = false;
    let finishPreview = () => {};
    const previewEnded = new Promise((resolve) => {
      finishPreview = () => resolve(undefined);
    });
    const { page, media, clips } = await captureMedia(context, clip, (event) => {
      if (previewStarted && event.type === 'playing') event.text = line;
      if (previewStarted && event.type === 'ended') finishPreview();
    });
    const before = await review(page, reader);
    await before.getByText(/Unassigned/).waitFor();
    /** @type {{file:string,t:number}[]} */
    const frames = [];
    /** @type {{t:number,text:string|null}[]} */
    const captions = [];
    const cdp = await context.newCDPSession(page);
    cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      const file = path.join(work, String(frames.length).padStart(5, '0') + '.jpg');
      writeFileSync(file, Buffer.from(data, 'base64'));
      frames.push({ file, t: metadata.timestamp ?? Date.now() / 1000 });
      void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined);
    });
    await cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 90,
      maxWidth: 1120,
      maxHeight: 630,
    });
    /** @param {string} label @param {number} [ms] */
    const say = async (label, ms = 2600) => {
      captions.push({ t: Date.now() / 1000, text: label });
      await page.waitForTimeout(ms);
    };
    await before.scrollIntoViewIfNeeded();
    await say('Mira is a nearby clue. The first quote is still unassigned.');
    await page.goto(base + '/settings#dialogue');
    await page.getByLabel('Extra dialogue tags', { exact: true }).fill('signals softly');
    await say('Enter the short phrase as it appears beside the quote.');
    await page.getByRole('button', { name: 'Save dialogue tags', exact: true }).click();
    await page.getByText('Dialogue tags saved.', { exact: true }).waitFor();
    await say('Save the tag. The saved list also lets you change or remove it.');
    await page.goto(reader);
    await page.getByRole('button', { name: 'Voices & effects', exact: true }).click();
    const mira = page.getByLabel(/^Mira ·/);
    await mira.selectOption('kokoro:bf_emma');
    await mira.and(page.locator('select:enabled')).waitFor({ state: 'visible' });
    await say('Assign Mira a voice in Voices & effects.');
    await page.getByRole('button', { name: 'Review dialogue', exact: true }).click();
    const after = page
      .getByRole('region', { name: 'Review dialogue' })
      .getByRole('listitem')
      .filter({ has: page.getByRole('blockquote').getByText(line, { exact: true }) })
      .first();
    await after.getByText(/Detected.*Mira/).waitFor();
    const posterAt = Date.now() / 1000;
    await say('Review dialogue now shows Mira as the detected speaker.');
    previewStarted = true;
    await after.getByRole('button', { name: 'Preview sentence 2' }).click();
    await say('Preview the sentence to hear the assigned voice.', 1800);
    await Promise.race([
      previewEnded,
      page.waitForTimeout(20_000).then(() => {
        throw new Error('Dialogue preview did not finish');
      }),
    ]);
    await page.waitForTimeout(400);
    if (!media.some(({ type }) => type === 'playing')) throw new Error('No generated audio played');
    const end = Date.now() / 1000;
    captions.push({ t: end, text: null });
    await cdp.send('Page.stopScreencast');
    const output = {
      directory: path.join(repoRoot, 'apps', 'web', 'public', 'tutorials'),
      name: 'dialogue-tags',
      ...viewport,
      posterAt,
    };
    await assemble({ work, media, frames, captions, end, clips, output });
  } finally {
    await browser.close();
  }
}
await record();
