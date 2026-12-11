// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify opt-in interface sounds through trusted browser interactions.
 * Scope: Preview, semantic cues, real delete and paste outcomes, and persisted preferences.
 * Does NOT belong: Auditory quality judgments or hardware playback verification.
 */
import { expect, test, type Page } from '@playwright/test';
import { interfaceSoundMode, playedCues, previewCue, watchCues } from './interface-sound-probe';

const mainLink = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Main', exact: true })
    .getByRole('link', { name, exact: true });

test('interface sounds preview while off and distinguish navigation, success and deletion', async ({
  page,
}) => {
  await watchCues(page);
  await page.goto('/settings#playback');
  const mode = interfaceSoundMode(page);
  const volume = page.getByRole('slider', { name: 'Interface sound volume' });
  await expect(mode).toHaveValue('off');
  await expect.poll(() => playedCues(page)).toEqual([]);
  const previewOptions = page.getByLabel('Sound to preview').locator('option');
  await expect(previewOptions).toHaveCount(12);
  const previews = new Map<string, string>();
  for (const name of await previewOptions.allTextContents())
    previews.set(name, await previewCue(page, name));
  const previewCount = previews.size;
  expect(previewCount).toBe(12);
  expect(new Set(previews.values()).size).toBe(12);
  const navigation = previews.get('Navigation');
  const success = previews.get('Success');
  const trash = previews.get('Delete');
  await expect(mode).toHaveValue('off');

  const playbackSettings = page.getByRole('navigation', { name: 'Settings sections' });
  await playbackSettings.getByRole('link', { name: 'Appearance', exact: true }).click();
  await expect(page).toHaveURL(/#appearance$/u);
  await playbackSettings.getByRole('link', { name: 'Playback', exact: true }).click();
  await expect(mode).toBeVisible();
  expect(await playedCues(page)).toHaveLength(previewCount);

  await volume.press('ArrowRight');
  await expect(volume).toHaveAttribute('aria-valuenow', '41');
  await mode.selectOption('full');
  await expect(mode).toHaveValue('full');
  await mainLink(page, 'Library').press('Enter');
  await expect(page).toHaveURL(/\/library$/u);
  await expect
    .poll(async () => (await playedCues(page))[previewCount]?.fingerprint)
    .toBe(navigation);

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
    .poll(async () =>
      (await playedCues(page)).slice(previewCount + 1).some((cue) => cue.fingerprint === success),
    )
    .toBe(true);

  await mainLink(page, 'Library').click();
  const options = page.getByRole('button', { name: `Options for ${title}` });
  const deletion = page.getByRole('dialog', { name: 'Delete this document?' });
  await options.click();
  await page.getByRole('button', { name: 'Delete…', exact: true }).click();
  await deletion.getByRole('button', { name: 'Cancel' }).click();
  await expect(deletion).toBeHidden();
  await expect(options).toBeVisible();
  expect(
    (await playedCues(page)).slice(previewCount + 1).some((cue) => cue.fingerprint === trash),
  ).toBe(false);

  await options.click();
  await page.getByRole('button', { name: 'Delete…', exact: true }).click();
  await deletion.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(options).toHaveCount(0);
  await expect
    .poll(
      async () =>
        (await playedCues(page)).slice(previewCount + 1).filter((cue) => cue.fingerprint === trash)
          .length,
    )
    .toBe(1);

  await page.goto('/settings#playback');
  await expect(mode).toHaveValue('full');
  await expect(volume).toHaveAttribute('aria-valuenow', '41');
  await mode.selectOption('off');
  await page.reload();
  await expect(mode).toHaveValue('off');
  await mainLink(page, 'Library').click();
  await expect(page).toHaveURL(/\/library$/u);
  expect(await playedCues(page)).toEqual([]);
});

test('prevented and programmatic interactions stay silent and a keyboard click sounds once', async ({
  page,
}) => {
  await watchCues(page);
  await page.goto('/settings#playback');
  await interfaceSoundMode(page).selectOption('full');
  await page.evaluate(() => {
    const fixture = document.createElement('div');
    fixture.style.cssText =
      'position: fixed; bottom: 0; z-index: 90; background: white; color: black';
    const input = document.createElement('input');
    input.setAttribute('aria-label', 'Quiet text field');
    const allowed = document.createElement('button');
    allowed.textContent = 'Accepted sound test';
    const blocked = document.createElement('button');
    blocked.textContent = 'Canceled sound test';
    document.addEventListener('click', (event) => {
      if (event.target === blocked) event.preventDefault();
    });
    fixture.append(input, allowed, blocked);
    document.body.append(fixture);
    allowed.click();
  });
  await page.getByRole('textbox', { name: 'Quiet text field' }).pressSequentially('quiet');
  await page.getByRole('button', { name: 'Canceled sound test' }).click();
  await page.getByRole('button', { name: 'Accepted sound test' }).press('Enter');
  await expect
    .poll(async () => (await playedCues(page)).filter((cue) => cue.ended))
    .toHaveLength(1);
  expect(await playedCues(page)).toHaveLength(1);
});

test('touch plays an enabled cue when audio is available and never starts narration @mobile', async ({
  page,
}) => {
  const canPlayCues = await page.evaluate(
    () => typeof AudioContext === 'function' && typeof AudioBufferSourceNode === 'function',
  );
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  if (canPlayCues) await watchCues(page);
  await page.goto('/settings#playback');
  const mode = interfaceSoundMode(page);
  await expect(mode).toHaveValue('off');
  await mode.selectOption('full');
  await expect(mode).toHaveValue('full');
  await page.getByRole('main').getByRole('link', { name: 'Help & Tutorials', exact: true }).tap();
  await expect(page).toHaveURL(/\/help$/u);
  if (canPlayCues) await expect.poll(async () => (await playedCues(page)).length).toBe(1);
  else
    test.info().annotations.push({
      type: 'audio',
      description: 'This browser runtime does not expose Web Audio.',
    });
  await expect(page.getByRole('region', { name: 'Audio player' })).toHaveCount(0);
  expect(errors).toEqual([]);
});
