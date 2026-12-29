// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify that Simple TTS reads real audio in the app without importing a Library entry.
 * Scope: Desktop navigation, paste and file opening, and the narrow-phone experience.
 * Does NOT belong: Document library ingestion and other player surfaces.
 */
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { expectNarrationAudio } from './helpers';

async function chooseVoice(page: Page, name: string) {
  await page.getByRole('button', { name: /^Voice: .*Change voice$/ }).click();
  await page.getByRole('textbox', { name: 'Search voices' }).fill(name);
  await page.getByRole('option', { name: new RegExp(`^${name}\\b`) }).click();
}

async function listen(page: Page, voiceId: string) {
  const prepared = page.waitForResponse((response) => {
    const endpoint = new URL(response.url()).pathname;
    return endpoint === '/api/voices/' + voiceId + '/preview';
  });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  expectNarrationAudio(await prepared);
  await expect(page.getByText('Finished reading')).toBeVisible();
}

test('pastes and reads with a chosen voice, then opens and edits a file outside the Library', async ({
  page,
  request,
}) => {
  const origin = await (await request.get('/api/documents')).text();
  await page.goto('/library');
  await page.getByRole('link', { name: 'Simple TTS', exact: true }).click();
  await expect(page).toHaveTitle(/Simple TTS/);
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeDisabled();
  const editor = page.getByLabel('Text to read');
  await editor.fill('a'.repeat(6001));
  await expect(page.getByText(/longer than 6,000 characters/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeDisabled();
  await editor.fill('The small garden is quiet this morning.');
  const voice = 'kokoro:bm_george';
  await chooseVoice(page, 'George');
  const sample = page.waitForResponse((response) =>
    response.url().endsWith('/api/voices/' + voice + '/preview'),
  );
  await page.getByRole('button', { name: 'Preview voice' }).click();
  expectNarrationAudio(await sample);
  await page.getByRole('button', { name: 'Stop preview' }).click();
  await expect(editor).toHaveValue('The small garden is quiet this morning.');
  await listen(page, voice);
  await page
    .getByLabel('Open file')
    .setInputFiles(path.join('tests', 'fixtures', 'documents', 'sample.docx'));
  await expect(editor).toHaveValue(/Thank you for reading/);
  await editor.fill('A few words were added to the open document.');
  await listen(page, voice);
  expect(await (await request.get('/api/documents')).text()).toBe(origin);
  await page.getByRole('link', { name: 'Library', exact: true }).click();
  await page.getByRole('link', { name: 'Simple TTS', exact: true }).click();
  await expect(editor).toHaveValue('');
});

test('Simple TTS changes the current voice level without restarting playback @cross-browser', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('ltts.narrationVolume') === null) {
      localStorage.setItem('ltts.narrationVolume', '32');
    }
    const original = HTMLMediaElement.prototype.play;
    const watch = { media: null as HTMLMediaElement | null, plays: 0 };
    Reflect.set(window, 'simpleVolume', watch);
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      watch.media = this;
      watch.plays++;
      this.muted = true;
      return original.call(this);
    };
  });
  await page.goto('/simple-tts');
  const slider = page.getByRole('slider', { name: 'Narration volume' });
  await expect(slider).toHaveAttribute('aria-valuenow', '32');
  await page
    .getByLabel('Text to read')
    .fill(
      'Through the open window we can hear the rain on the garden path and the quiet ticking of the clock in the hall.',
    );
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const reading = () =>
    page.evaluate(() => {
      const { media, plays } = Reflect.get(window, 'simpleVolume') as {
        media: HTMLMediaElement | null;
        plays: number;
      };
      return [plays, media?.volume, media?.paused];
    });
  // WebKit can read back 32% as 0.32000014185905457 after the audio backend starts.
  await expect.poll(reading).toEqual([1, expect.closeTo(0.32, 6), false]);
  await slider.press('End');
  await expect.poll(reading).toEqual([1, 1, false]);
  await slider.press('Home');
  await expect.poll(reading).toEqual([1, 0, false]);
  await page.reload();
  await expect(slider).toHaveAttribute('aria-valuenow', '0');
});

test('fits the phone and plays a short passage @mobile', async ({ page }) => {
  await page.goto('/library');
  await page.getByRole('link', { name: 'TTS', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Simple TTS' })).toBeVisible();
  await expect(page.getByLabel('Open file')).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  );
  await page.getByLabel('Text to read').fill('A short passage plays on the phone.');
  await chooseVoice(page, 'Heart');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeInViewport();
  await listen(page, 'kokoro:af_heart');
});

test('plays a long paragraph through real chunk transitions without saving it', async ({
  page,
  request,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'The output-isolation probe is verified with Chromium.');
  await page.addInitScript(() => {
    const events: { kind: string; at: number; muted: boolean; time: number; src: string }[] = [];
    Reflect.set(window, 'simplePlaybackProbe', events);
    const OriginalAudio = window.Audio;
    window.Audio = new Proxy(OriginalAudio, {
      construct(target, args) {
        const media = Reflect.construct(target, args) as HTMLAudioElement;
        media.muted = true;
        for (const kind of ['playing', 'ended']) {
          media.addEventListener(kind, () =>
            events.push({
              kind,
              at: performance.now(),
              muted: media.muted,
              time: media.currentTime,
              src: media.currentSrc,
            }),
          );
        }
        return media;
      },
    });
  });
  const before = await (await request.get('/api/documents')).text();
  const sentences = [
    'The volunteers came back to the community garden after lunch to water the seedlings and check the new signs beside the paths.',
    'A few neighbors stopped by to ask what they could plant in the shade, so we showed them the beds near the wall and offered them some seeds.',
    'By the end of the afternoon, everyone had somewhere to sit and a list of jobs for next weekend.',
    'The caretaker put the tools away and took one last walk around the beds before she shut the gate for the night.',
  ];
  const prepared = new Map<string, string>();
  page.on('response', (response) => {
    if (response.url().endsWith('/api/voices/kokoro:af_heart/preview') && response.ok()) {
      const audioUrl = response.headers()['x-audio-url'];
      if (audioUrl) {
        prepared.set(
          new URL(audioUrl, response.url()).href,
          (response.request().postDataJSON() as { text: string }).text,
        );
      }
    }
  });
  await page.goto('/simple-tts');
  await page.getByLabel('Text to read').fill(sentences.join(' '));
  await chooseVoice(page, 'Heart');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByText('Finished reading')).toBeVisible({ timeout: 120_000 });
  const events = await page.evaluate(
    () =>
      Reflect.get(window, 'simplePlaybackProbe') as {
        kind: string;
        at: number;
        muted: boolean;
        time: number;
        src: string;
      }[],
  );
  expect(prepared.size).toBe(2);
  expect(events.map(({ kind }) => kind)).toEqual(['playing', 'ended', 'playing', 'ended']);
  expect(
    events.filter(({ kind }) => kind === 'playing').map(({ src }) => prepared.get(src)),
  ).toEqual([sentences.slice(0, 3).join(' '), sentences[3]]);
  expect(events.every(({ muted }) => muted)).toBe(true);
  expect(events[1]!.time).toBeGreaterThan(5);
  expect(events[3]!.time).toBeGreaterThan(2);
  const gap = events[2]!.at - events[1]!.at;
  console.log(`Muted Simple TTS chunk transition: ${Math.round(gap)} ms`);
  expect(gap).toBeLessThan(2_000);
  expect(await (await request.get('/api/documents')).text()).toBe(before);
});
