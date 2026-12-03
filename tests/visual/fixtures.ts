// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Stable app state for the appearance screenshots.
 * Scope: Real imported passages, fixed visible timestamps and one timed narration fixture.
 * Does NOT belong: Visual assertions or production data.
 */
import { expect, type Page } from '@playwright/test';
import type { DocumentDetail, EngineInfo } from '../../apps/web/src/api/types';

const stamp = '2026-04-18T10:30:00.000Z';
export const passageTitle = 'The Lantern at Greywater';
export const passage = [
  'The lantern burned steadily. Mara watched its reflection ripple across the landing as the ferry pulled away.',
  'A soft wind moved through the reeds. Far across the water, a small light appeared at the edge of the village.',
  'She folded the letter and slipped it into her coat. There would be time to read it when the boat reached the other shore.',
].join('\n\n');

export async function prepareAppearance(page: Page, settings: Record<string, string> = {}) {
  await page.clock.setFixedTime(new Date(stamp));
  await page.addInitScript((preferences) => {
    localStorage.setItem(
      'ttsnative.walkthrough',
      JSON.stringify({ version: 1, lessonId: 'welcome', status: 'skipped' }),
    );
    for (const [key, value] of Object.entries(preferences)) localStorage.setItem(key, value);
  }, settings);
  // This server deliberately runs without models. Show the normal ready shell for these scenes.
  const engines = await page.request.get('/api/engines');
  expect(engines.ok()).toBe(true);
  const ready = ((await engines.json()) as EngineInfo[]).map((engine) =>
    engine.id === 'kokoro' ? { ...engine, status: 'ready' } : engine,
  );
  await page.route('**/api/engines', (route) => route.fulfill({ json: ready }));
}

export async function openApp(page: Page, path: string) {
  const engines = page.waitForResponse((response) => response.url().endsWith('/api/engines'));
  await page.goto(path);
  await engines;
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.getByText('Install the voice model to start listening')).toHaveCount(0);
}

export async function importPassage(page: Page, title: string, text: string) {
  const response = await page.request.post('/api/documents/text', {
    headers: { 'X-LTTS-Client': 'web' },
    data: { title, text },
  });
  expect(response.ok()).toBe(true);
  return (await response.json()) as DocumentDetail;
}

export async function libraryFixture(page: Page) {
  const book = await importPassage(page, passageTitle, passage);
  const documents = [
    book,
    await importPassage(
      page,
      'The Tidal Atlas',
      'At low tide the reefs appeared as dark lines in the shallows.',
    ),
    await importPassage(
      page,
      'Through the Orchard',
      'She took the old stone path home between the pear trees.',
    ),
  ].map((doc) => ({ ...doc, createdAt: stamp, lastOpenedAt: null }));
  const started = {
    ...documents[0]!,
    lastOpenedAt: stamp,
    progress: { percent: 17, segmentIndex: 1, updatedAt: stamp, voiceId: 'kokoro:af_heart' },
  };
  // Do not let other scenarios or repeated runs add cards to the captured Library.
  await page.route('**/api/documents', (route) =>
    route.fulfill({ json: [started, ...documents.slice(1)] }),
  );
  await page.route(`**/api/documents/${book.id}`, (route) => route.fulfill({ json: started }));
  return started;
}

export async function writingFixture(page: Page) {
  const id = '1'.repeat(32);
  const title = 'Notes from Greywater';
  const text = '## At the landing\n\n' + passage;
  await page.route(`**/api/manuscripts/${id}`, (route) =>
    route.fulfill({
      json: {
        id,
        title,
        author: 'Mara Bell',
        createdAt: stamp,
        createdAtInferred: false,
        updatedAt: stamp,
        revision: 2,
        wordCount: text.match(/\p{L}+/gu)?.length ?? 0,
        chapterCount: 1,
        chapters: [{ id: '2'.repeat(32), title: 'At the landing', text }],
      },
    }),
  );
  return { id, title };
}

export async function pinNarrationWord(page: Page) {
  const audioPath = '/api/visual-fixture.wav';
  const seconds = 45;
  // Fixed RIFF header for 45 seconds of mono 8-bit PCM at 8000 Hz, followed by silence.
  const header = Buffer.from(
    '52494646647e050057415645666d74201000000001000100401f0000401f00000100080064617461407e0500',
    'hex',
  );
  const wav = Buffer.concat([header, Buffer.alloc(seconds * 8000, 128)]);
  await page.route('**/segments/*/audio?*', (route) =>
    route.fulfill({
      contentType: 'audio/wav',
      headers: {
        'X-Audio-Url': audioPath,
        'X-Audio-Duration': String(seconds),
        'X-Word-Timings': '[[0,1000],[1000,2000],[2000,3000],[3000,45000]]',
      },
      body: wav,
    }),
  );
  await page.route(`**${audioPath}`, (route) =>
    route.fulfill({ contentType: 'audio/wav', body: wav }),
  );
  await page.addInitScript(
    ({ path, second }) => {
      const time = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!;
      Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
        ...time,
        get(this: HTMLMediaElement) {
          return this.src.endsWith(path) ? second : time.get!.call(this);
        },
      });
      // The real WAV loads and the player stays active. Only the reported narration clock is held.
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = async function () {
        await play.call(this);
        if (this.src.endsWith(path)) this.dispatchEvent(new Event('timeupdate'));
      };
    },
    { path: audioPath, second: 1.5 },
  );
}

export async function settleAppearance(page: Page) {
  await page.mouse.move(0, 0);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
}
