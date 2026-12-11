// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify interface audio stays on its own path during real Kokoro playback and export.
 * Scope: Background music, a placed effect, active narration, mute, pause, and WAV parity.
 * Does NOT belong: Acoustic quality or physical output-device verification.
 */
import { expect, test, type Page } from '@playwright/test';
import { isSegmentAudio, pasteText, play, waitForActiveSegment } from './helpers';
import { interfaceSoundMode, playedCues, watchCues } from './interface-sound-probe';
import { watchMusic } from './music-probe';

const STORY =
  'The ancient door slowly creaked open, and the lighthouse keeper waited in the passage for a little while with the lamp held low, thinking about the letters he had left on the desk by the window before leaving for the evening. ' +
  'On the other side of the hill, the last light of the afternoon was fading over the rooftops, and the road to the village looked farther away than it had when the morning began. ' +
  'He looked back toward the cliffs and decided to take the longer road home, past the closed shop and the empty field.';

async function watchNarration(page: Page) {
  await page.addInitScript(() => {
    const original = HTMLMediaElement.prototype.play;
    const watch = { media: null as HTMLAudioElement | null, plays: 0 };
    Reflect.set(window, 'ttsNarrationIsolation', watch);
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (this instanceof HTMLAudioElement) {
        watch.media = this;
        watch.plays += 1;
      }
      return original.call(this);
    };
    if (localStorage.getItem('ltts.interfaceSounds') === null)
      localStorage.setItem('ltts.interfaceSounds', JSON.stringify({ mode: 'full', volume: 40 }));
  });
  return () =>
    page.evaluate(() => {
      const watch = Reflect.get(window, 'ttsNarrationIsolation') as {
        media: HTMLAudioElement | null;
        plays: number;
      };
      return {
        plays: watch.plays,
        position: watch.media?.currentTime ?? 0,
        src: watch.media?.currentSrc,
        paused: watch.media?.paused,
        volume: watch.media?.volume,
      };
    });
}

async function beginExport(page: Page, documentId: string): Promise<string> {
  const response = await page.request.post('/api/exports', {
    headers: { 'X-LTTS-Client': 'e2e' },
    data: { documentId, voiceId: 'kokoro:af_heart', format: 'wav' },
  });
  expect(response.status()).toBe(202);
  const { id } = (await response.json()) as { id: string };
  return id;
}

async function finishedWav(page: Page, id: string): Promise<Buffer> {
  await expect
    .poll(
      async () => {
        const response = await page.request.get(`/api/jobs/${id}`);
        return ((await response.json()) as { status: string }).status;
      },
      { timeout: 60000 },
    )
    .toBe('succeeded');
  const response = await page.request.get(`/api/exports/${id}/download`);
  expect(response.ok()).toBe(true);
  return response.body();
}

test('interface cues leave real narration, music, effects and WAV serialization independent', async ({
  page,
}) => {
  const narration = await watchNarration(page);
  const music = await watchMusic(page);
  await watchCues(page);
  await pasteText(
    page,
    `${STORY} He opened the ledger and marked the next watch under entry ${Date.now()}.`,
    'Interface isolation',
  );
  const documentId = new URL(page.url()).pathname.split('/').at(-1)!;
  await page.getByRole('tab', { name: 'Sounds' }).click();
  const sounds = page.getByRole('tabpanel');
  await sounds.getByRole('button', { name: 'Analyse this chapter' }).click();
  await sounds
    .getByRole('button', { name: /^Accept the suggestion for/ })
    .first()
    .click();
  await sounds.getByRole('switch', { name: 'Sound effects' }).click();

  const player = page.getByRole('region', { name: 'Audio player' });
  const openMixer = () => player.getByRole('button', { name: /^Audio mixer/ }).click();
  await openMixer();
  const mixer = page.getByRole('dialog', { name: 'Audio mixer' });
  await mixer.getByRole('switch', { name: 'Background music' }).click();
  await page.keyboard.press('Escape');

  const narrationResponse = page.waitForResponse((response) => isSegmentAudio(response, 0));
  const effectResponse = page.waitForResponse((response) =>
    response.url().endsWith('/sfx/door-creak.mp3'),
  );
  await play(page);
  expect((await narrationResponse).ok()).toBe(true);
  expect((await effectResponse).ok()).toBe(true);
  await waitForActiveSegment(page, 0);
  await expect.poll(music.tracks).toBe(1);
  const before = await narration();
  expect(before.src).toBeTruthy();
  expect(before.paused).toBe(false);

  const exportWithPlayback = await beginExport(page, documentId);
  const cuesBefore = (await playedCues(page)).length;
  await page.getByRole('tab', { name: 'Bookmarks' }).click({ timeout: 5000 });
  await expect
    .poll(async () =>
      (await playedCues(page))
        .slice(cuesBefore)
        .some(({ fingerprint }) => Number(fingerprint.split(':')[0]) < 15000),
    )
    .toBe(true);
  await expect.poll(async () => (await narration()).position).toBeGreaterThan(before.position);
  expect(await narration()).toMatchObject({ src: before.src, plays: before.plays, paused: false });

  await openMixer();
  await mixer.getByRole('slider', { name: 'Narration volume' }).press('Home');
  await expect.poll(async () => (await narration()).volume).toBe(0);
  await page.keyboard.press('Escape');

  await page
    .getByRole('navigation', { name: 'Main', exact: true })
    .getByRole('link', { name: 'Settings', exact: true })
    .click();
  await page
    .getByRole('navigation', { name: 'Settings sections' })
    .getByRole('link', { name: 'Playback', exact: true })
    .click();
  const whileSwitching = await narration();
  expect(whileSwitching.paused).toBe(false);
  const mode = interfaceSoundMode(page);
  for (const value of ['minimal', 'off', 'full']) {
    await mode.selectOption(value);
    await expect(mode).toHaveValue(value);
    expect(await narration()).toMatchObject({
      src: whileSwitching.src,
      plays: whileSwitching.plays,
      paused: false,
      volume: 0,
    });
  }
  await expect
    .poll(async () => (await narration()).position)
    .toBeGreaterThan(whileSwitching.position);
  expect(await music.tracks()).toBe(1);

  await player.getByRole('button', { name: 'Pause', exact: true }).click();
  const paused = await narration();
  await openMixer();
  expect(await narration()).toMatchObject({ plays: paused.plays, paused: true });
  await expect.poll(music.tracks).toBe(0);

  const activeWav = await finishedWav(page, exportWithPlayback);
  await page.goto('/settings#playback');
  await interfaceSoundMode(page).selectOption('off');
  const quietWav = await finishedWav(page, await beginExport(page, documentId));
  expect(activeWav.subarray(0, 4).toString()).toBe('RIFF');
  expect(activeWav.equals(quietWav)).toBe(true);
});

test('an installed Chatterbox voice keeps playing through an interface cue', async ({ page }) => {
  test.setTimeout(180000);
  const voicesResponse = await page.request.get('/api/voices');
  const voices = (await voicesResponse.json()) as { id: string; available: boolean }[];
  const voice = voices.find(({ id, available }) => available && id === 'chatterbox:default');
  test.skip(!voice, 'Chatterbox is optional and is not installed in this test instance.');
  const narration = await watchNarration(page);
  await watchCues(page);
  const headers = { 'X-LTTS-Client': 'e2e' };
  const engineResponse = await page.request.get('/api/engines');
  const engines = (await engineResponse.json()) as {
    id: string;
    performance?: { preference: string };
  }[];
  const previous = engines.find(({ id }) => id === 'chatterbox')?.performance?.preference ?? 'auto';
  const setDevice = (preference: string) =>
    page.request.put('/api/engines/chatterbox/performance', {
      headers,
      data: { preference },
    });
  const changedDevice = previous !== 'cpu';
  if (changedDevice) expect((await setDevice('cpu')).ok()).toBe(true);
  try {
    const created = await page.request.post('/api/documents/text', {
      headers,
      data: { title: 'Chatterbox interface isolation', text: STORY },
    });
    expect(created.status()).toBe(201);
    const { id } = (await created.json()) as { id: string };
    let receivedAudio = false;
    page.on('response', (response) => {
      if (
        response.ok() &&
        response.url().includes(`/documents/${id}/segments/`) &&
        isSegmentAudio(response) &&
        new URL(response.url()).searchParams.get('voice') === voice!.id
      ) {
        receivedAudio = true;
      }
    });
    await page.goto(`/read/${id}`);
    const player = page.getByRole('region', { name: 'Audio player' });
    const picker = player.getByRole('button', { name: /^Voice:/ });
    await picker.click({ timeout: 5000 });
    await page.getByRole('option', { name: /Chatterbox default/i }).click({ timeout: 5000 });
    await expect(picker).toHaveAccessibleName(/Voice: Chatterbox default/i);
    await play(page);
    await expect
      .poll(async () => (await narration()).position, { timeout: 150000 })
      .toBeGreaterThan(0.3);
    const before = await narration();
    const cueCount = (await playedCues(page)).length;
    await player.getByRole('button', { name: /^Audio mixer/ }).click();
    await expect.poll(async () => (await playedCues(page)).length).toBeGreaterThan(cueCount);
    await expect.poll(async () => (await narration()).position).toBeGreaterThan(before.position);
    expect(await narration()).toMatchObject({
      src: before.src,
      plays: before.plays,
      paused: false,
    });
    await expect.poll(() => receivedAudio).toBe(true);
  } finally {
    if (changedDevice) await setDevice(previous);
  }
});
