// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify opt-in interface sounds through trusted browser interactions.
 * Scope: Preview, semantic cues, real delete and paste outcomes, and persisted preferences.
 * Does NOT belong: Auditory quality judgments or hardware playback verification.
 */
import { expect, test, type Page } from '@playwright/test';

interface PlayedCue {
  fingerprint: string;
  ended: boolean;
}

const PROBE = 'ttsTestInterfaceSounds';

async function watchCues(page: Page) {
  await page.addInitScript((key) => {
    const played: PlayedCue[] = [];
    Reflect.set(window, key, played);
    const nativeStart = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (
      this: AudioBufferSourceNode,
      ...args: Parameters<typeof nativeStart>
    ) {
      nativeStart.apply(this, args);
      if (!this.buffer) return;
      const samples = this.buffer.getChannelData(0);
      let hash = 0;
      for (let offset = 0; offset < samples.length; offset += 19) {
        hash = Math.imul(hash ^ Math.round(samples[offset]! * 32768), 16777619);
      }
      const cue = { fingerprint: `${samples.length}:${hash}`, ended: false };
      played.push(cue);
      this.addEventListener('ended', () => (cue.ended = true), { once: true });
    };
  }, PROBE);
}

function playedCues(page: Page): Promise<PlayedCue[]> {
  return page.evaluate((key) => Reflect.get(window, key) as PlayedCue[], PROBE);
}

async function previewCue(page: Page, name: string): Promise<string> {
  const count = (await playedCues(page)).length;
  await page.getByLabel('Sound to preview').selectOption({ label: name });
  await page.getByRole('button', { name: 'Preview sound' }).click();
  await expect.poll(async () => (await playedCues(page))[count]?.ended).toBe(true);
  return (await playedCues(page))[count]!.fingerprint;
}

const mainLink = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Main', exact: true })
    .getByRole('link', { name, exact: true });

test('interface sounds preview while off and distinguish navigation, success and deletion', async ({
  page,
}) => {
  await watchCues(page);
  await page.goto('/settings#playback');
  const enabled = page.getByRole('switch', { name: 'Interface sounds' });
  const volume = page.getByRole('slider', { name: 'Interface sound volume' });
  await expect(enabled).not.toBeChecked();
  await expect.poll(() => playedCues(page)).toEqual([]);

  const navigation = await previewCue(page, 'Navigation');
  const success = await previewCue(page, 'Success');
  const trash = await previewCue(page, 'Delete');
  expect(new Set([navigation, success, trash]).size).toBe(3);
  await expect(enabled).not.toBeChecked();

  const playbackSettings = page.getByRole('navigation', { name: 'Settings sections' });
  await playbackSettings.getByRole('link', { name: 'Appearance', exact: true }).click();
  await expect(page).toHaveURL(/#appearance$/u);
  await playbackSettings.getByRole('link', { name: 'Playback', exact: true }).click();
  await expect(enabled).toBeVisible();
  expect(await playedCues(page)).toHaveLength(3);

  await volume.press('ArrowRight');
  await expect(volume).toHaveAttribute('aria-valuenow', '41');
  await enabled.click();
  await expect(enabled).toBeChecked();
  await mainLink(page, 'Library').press('Enter');
  await expect(page).toHaveURL(/\/library$/u);
  await expect.poll(async () => (await playedCues(page))[3]?.fingerprint).toBe(navigation);

  const title = 'Interface Sound Test Document';
  await page.getByRole('button', { name: 'Paste text', exact: true }).first().click();
  const paste = page.getByRole('dialog', { name: 'Paste text' });
  await paste.getByLabel('Title (optional)').fill(title);
  await paste
    .getByRole('textbox', { name: 'Text', exact: true })
    .fill('The old ferry crossed the bay.');
  await paste.getByRole('button', { name: 'Add to library' }).click();
  await expect(page).toHaveURL(/\/read\/[0-9a-f]{32}$/u);
  await expect
    .poll(async () => (await playedCues(page)).slice(4).some((cue) => cue.fingerprint === success))
    .toBe(true);

  await mainLink(page, 'Library').click();
  const options = page.getByRole('button', { name: `Options for ${title}` });
  const deletion = page.getByRole('dialog', { name: 'Delete this document?' });
  await options.click();
  await page.getByRole('button', { name: 'Delete…', exact: true }).click();
  await deletion.getByRole('button', { name: 'Cancel' }).click();
  await expect(deletion).toBeHidden();
  await expect(options).toBeVisible();
  expect((await playedCues(page)).slice(4).some((cue) => cue.fingerprint === trash)).toBe(false);

  await options.click();
  await page.getByRole('button', { name: 'Delete…', exact: true }).click();
  await deletion.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(options).toHaveCount(0);
  await expect
    .poll(
      async () =>
        (await playedCues(page)).slice(4).filter((cue) => cue.fingerprint === trash).length,
    )
    .toBe(1);

  await page.goto('/settings#playback');
  await expect(enabled).toBeChecked();
  await expect(volume).toHaveAttribute('aria-valuenow', '41');
  await enabled.click();
  await page.reload();
  await expect(enabled).not.toBeChecked();
  await mainLink(page, 'Library').click();
  await expect(page).toHaveURL(/\/library$/u);
  expect(await playedCues(page)).toEqual([]);
});

test('touch starts an enabled interface cue without starting narration @mobile', async ({
  page,
}) => {
  await watchCues(page);
  await page.goto('/settings#playback');
  const enabled = page.getByRole('switch', { name: 'Interface sounds' });
  await expect(enabled).not.toBeChecked();
  await enabled.tap();
  await expect(enabled).toBeChecked();
  await page.getByRole('main').getByRole('link', { name: 'Help & Tutorials', exact: true }).tap();
  await expect(page).toHaveURL(/\/help$/u);
  await expect.poll(async () => (await playedCues(page)).length).toBe(1);
  await expect(page.getByRole('region', { name: 'Audio player' })).toHaveCount(0);
});
