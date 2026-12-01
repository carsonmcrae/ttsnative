// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify native WAV preview and playback in a disposable library.
 * Scope: Measure a browser's decoded signal and test pause, removal and assignment cleanup.
 * Does NOT belong: Narration synthesis quality or real-device listening.
 */
import { expect, test } from '@playwright/test';
import { pasteText, play } from './helpers';

function tone(seconds: number, hz: number): Buffer {
  const samples = seconds * 8000;
  const data = Buffer.alloc(44 + samples * 2);
  data.write('RIFF');
  data.writeUInt32LE(data.length - 8, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(8000, 24);
  data.writeUInt32LE(16000, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++)
    data.writeInt16LE(Math.round(4500 * Math.sin((2 * Math.PI * hz * i) / 8000)), 44 + i * 2);
  return data;
}

test('an imported WAV previews, follows the mixer and can be removed without a dangling assignment', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = AudioContext.prototype.createMediaElementSource;
    AudioContext.prototype.createMediaElementSource = function (element) {
      const node = original.call(this, element);
      // Tap the real decoded signal without a second output to the speakers.
      const analyser = this.createAnalyser();
      node.connect(analyser);
      Object.assign(window, { importedProbe: { element, analyser } });
      return node;
    };
  });
  await pasteText(page, 'A synthetic fixture for the imported soundtrack.', 'Media playback check');
  const reader = page.url();
  const doc = reader.split('/').at(-1)!;
  await page.goto(`/settings?document=${doc}#storage`);
  await page.getByLabel('Import WAV file').setInputFiles({
    name: 'Offline test melody.wav',
    mimeType: 'audio/wav',
    buffer: tone(2, 220),
  });
  const preview = page.getByLabel('Preview Offline test melody');
  await expect(preview).toBeVisible();
  await preview.evaluate(async (node) => {
    const audio = node as HTMLAudioElement;
    await audio.play();
  });
  await expect
    .poll(() => preview.evaluate((node) => (node as HTMLAudioElement).currentTime))
    .toBeGreaterThan(0);
  const id = await page.getByLabel('Managed audio').inputValue();
  await page.getByRole('button', { name: 'Assign here' }).click();
  await expect(page.getByText('Assigned here: Offline test melody')).toBeVisible();

  // Keep this test independent of installed narration models. The imported track, Web Audio graph,
  // upload, assignment, download, media decoding, and mixer all use the production paths.
  await page.route('**/segments/*/audio?*', (route) =>
    route.fulfill({
      contentType: 'audio/wav',
      headers: { 'X-Audio-Duration': '20' },
      body: tone(20, 90),
    }),
  );
  await page.goto(reader);
  await play(page);
  const player = page.getByRole('region', { name: 'Audio player' });
  await player
    .getByRole('button', { name: /^Audio mixer/ })
    .filter({ visible: true })
    .click();
  const mixer = page.getByRole('dialog', { name: 'Audio mixer' });
  await expect(mixer.getByText('Offline test melody')).toBeVisible();
  await mixer.getByRole('switch', { name: 'Background music' }).click();
  const measurement = () =>
    page.evaluate(() => {
      const probe = (
        window as Window & { importedProbe?: { element: HTMLAudioElement; analyser: AnalyserNode } }
      ).importedProbe;
      if (!probe) return { peak: 0, paused: true, src: '' };
      const samples = new Float32Array(probe.analyser.fftSize);
      probe.analyser.getFloatTimeDomainData(samples);
      return { peak: Math.max(...samples), paused: probe.element.paused, src: probe.element.src };
    });
  await expect.poll(async () => (await measurement()).peak).toBeGreaterThan(0.05);
  expect((await measurement()).src).toContain(`/documents/${doc}/media/${id}/audio`);
  await page.keyboard.press('Escape');
  await player.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect.poll(async () => (await measurement()).paused).toBe(true);
  await page.goto(`/settings?media=${id}#storage`);
  await page.getByRole('button', { name: 'Remove imported item' }).click();
  await page.getByRole('button', { name: 'Remove item', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Remove imported item' })).toHaveCount(0);
  await expect
    .poll(async () => (await page.request.get(`/api/documents/${doc}/media`)).json())
    .toEqual([]);
});
