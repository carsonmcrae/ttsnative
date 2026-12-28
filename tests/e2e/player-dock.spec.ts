// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the player dock can resize and close with a saved position.
 * Scope: Pointer, wheel and keyboard interaction, short-window layout, and reopening after closing.
 * Does NOT belong: Voice synthesis quality or physical audio devices.
 */
import { expect, test, type Locator } from '@playwright/test';
import { pasteText } from './helpers';

test('resizes the dock and saves the current position when closing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await pasteText(
    page,
    'First sentence in the dock test. Second sentence in the dock test.',
    'Dock test',
  );
  const reader = page.url();
  const player = page.getByRole('region', { name: 'Audio player' });
  const grip = player.getByRole('slider', { name: 'Player size' });
  const play = player.getByRole('button', { name: 'Play', exact: true });
  await expect(grip).toHaveAttribute('aria-valuenow', '145');
  const original = (await play.boundingBox())!.height;
  const bounds = (await grip.boundingBox())!;
  expect(bounds.height).toBeGreaterThanOrEqual(24);
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2 + 80, {
    steps: 8,
  });
  await page.mouse.up();
  await expect(grip).toHaveAttribute('aria-valuenow', '105');
  expect((await play.boundingBox())!.height).toBeLessThan(original);
  await expect(player.getByRole('button', { name: 'Close reader' })).toBeInViewport();
  await expect(player.getByRole('button', { name: 'Keyboard shortcuts' })).toBeInViewport();
  await grip.hover();
  await page.mouse.wheel(0, 100);
  await expect(grip).toHaveAttribute('aria-valuenow', '100');
  await grip.hover();
  await page.mouse.wheel(0, -100);
  await expect(grip).toHaveAttribute('aria-valuenow', '105');

  await page.setViewportSize({ width: 390, height: 450 });
  await grip.press('End');
  await expect(grip).toHaveAttribute('aria-valuenow', '127');
  await expect(play).toBeInViewport({ ratio: 1 });
  await expect(player.getByRole('slider', { name: 'Position in document' })).toBeInViewport();
  const dock = (await player.boundingBox())!;
  expect(dock.height).toBeLessThanOrEqual(225);
  expect(dock.x + dock.width).toBeLessThanOrEqual(390);

  await player.getByRole('button', { name: 'Next sentence' }).click();
  await expect(player.getByRole('slider', { name: 'Position in document' })).toHaveAttribute(
    'aria-valuetext',
    'Sentence 2 of 2',
  );
  const close = player.getByRole('button', { name: 'Close reader' });
  await close.click();
  const confirm = page.getByRole('dialog', { name: 'Close reader?' });
  await expect(confirm).toContainText('saves your current reading position');
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(player).toBeVisible();
  await expect(close).toBeFocused();
  await close.click();
  await confirm.getByRole('button', { name: 'Save and close' }).click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(player).toHaveCount(0);
  await page.goto(reader);
  await expect(player.getByRole('slider', { name: 'Position in document' })).toHaveAttribute(
    'aria-valuetext',
    'Sentence 2 of 2',
  );
});

test('closing the dock on another page keeps that page open', async ({ page }) => {
  await pasteText(page, 'One sentence for a persistent dock.', 'Off-reader dock test');
  const player = page.getByRole('region', { name: 'Audio player' });
  await expect(player).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Settings' })
    .click();
  await player.hover();
  await player.getByRole('button', { name: 'Close reader' }).click();
  await page.getByRole('button', { name: 'Save and close' }).click();
  await expect(player).toHaveCount(0);
  await expect(page).toHaveURL(/\/settings$/);
});

test('seeks within a single short Library sentence while playing and paused', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'The output-isolation probe is verified with Chromium.');
  await page.addInitScript(() => {
    const OriginalAudio = window.Audio;
    window.Audio = new Proxy(OriginalAudio, {
      construct(target, args) {
        const audio = Reflect.construct(target, args) as HTMLAudioElement;
        audio.muted = true;
        audio.addEventListener('playing', () => Reflect.set(window, 'shortClipProbe', audio));
        audio.addEventListener('seeking', () =>
          Reflect.set(window, 'shortClipSeekTarget', audio.currentTime),
        );
        return audio;
      },
    });
  });
  await pasteText(page, 'The small garden was quiet in the morning.', 'Short clip seeking');
  const player = page.getByRole('region', { name: 'Audio player' });
  const read = () =>
    page.evaluate(() => {
      const audio = Reflect.get(window, 'shortClipProbe') as HTMLAudioElement | undefined;
      if (!audio) return { duration: 0, time: 0, paused: true, muted: false };
      return {
        duration: audio.duration,
        time: audio.currentTime,
        paused: audio.paused,
        muted: audio.muted,
      };
    });
  await player.getByRole('button', { name: 'Play', exact: true }).click();
  const slider = player.getByRole('slider', { name: 'Position in audio' });
  await expect(slider).toBeVisible();
  await expect.poll(async () => (await read()).time).toBeGreaterThan(0.1);
  // The media clock can advance before the rendered slider receives its first timeupdate.
  await expect
    .poll(async () => Number(await slider.getAttribute('aria-valuenow')))
    .toBeGreaterThan(0);
  const started = await read();
  expect(started.muted).toBe(true);
  expect(started.duration).toBeLessThan(10);
  const seekTarget = () =>
    page.evaluate(() => Reflect.get(window, 'shortClipSeekTarget') as number);
  await slider.press('Home');
  await expect.poll(seekTarget).toBe(0);
  await slider.press('ArrowRight');
  await expect.poll(seekTarget).toBeGreaterThanOrEqual(0.1);
  await slider.press('Home');
  await expect.poll(seekTarget).toBe(0);
  expect((await read()).paused).toBe(false);
  await player.getByRole('button', { name: 'Pause', exact: true }).click();
  const paused = await read();
  await slider.press('ArrowRight');
  expect((await read()).time).toBeGreaterThan(paused.time);
  await slider.press('Home');
  expect(await read()).toMatchObject({ time: 0, paused: true, muted: true });
});

async function centerOf(control: Locator): Promise<number> {
  const bounds = await control.boundingBox();
  if (!bounds) throw new Error('Cannot measure a missing control');
  return bounds.x + bounds.width / 2;
}

test('aligns the header, grip and transport and reveals dock actions on hover or focus', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await pasteText(page, 'A fixture for checking the shared centerline.', 'A centered player');
  const player = page.getByRole('region', { name: 'Audio player' });
  await expect(player).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Library' })
    .click();
  const title = page.getByRole('banner').getByText('Library', { exact: true });
  const pane = page.getByRole('main');
  const play = player.getByRole('button', { name: 'Play', exact: true });
  const grip = player.getByRole('slider', { name: 'Player size' });
  const close = player.getByRole('button', { name: 'Close reader' });
  const actions = player.locator('.dock-actions');
  const aligned = async () => {
    const [center, ...controls] = await Promise.all([pane, title, grip, play].map(centerOf));
    for (const control of controls) expect(Math.abs(control - center!)).toBeLessThanOrEqual(1);
  };

  await page.mouse.move(0, 0);
  await expect(actions).toHaveCSS('opacity', '0');
  await expect(grip).toHaveCSS('pointer-events', 'none');
  await expect(close).toHaveCSS('pointer-events', 'none');
  await aligned();
  await play.hover();
  await expect(actions).toHaveCSS('opacity', '1');
  await expect(close).toHaveCSS('pointer-events', 'auto');
  const [dock, button] = await Promise.all([player.boundingBox(), close.boundingBox()]);
  expect(Math.abs(button!.x + button!.width - dock!.x - dock!.width)).toBeLessThanOrEqual(1);
  expect(button!.y - dock!.y).toBeLessThanOrEqual(1);
  await page.mouse.move(0, 0);
  await play.focus();
  await expect(actions).toHaveCSS('opacity', '1');
  await expect(grip).toHaveCSS('pointer-events', 'auto');
  await grip.press('End');
  await aligned();

  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await aligned();
  await grip.press('Home');
  await aligned();
  await page.setViewportSize({ width: 390, height: 450 });
  await grip.press('End');
  await aligned();
});

test.describe('dock on touch screens', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 620 } });

  test('keeps the grip and close button available before a tap', async ({ page }) => {
    await pasteText(page, 'A document for the touch controls.', 'Touch fixture');
    const player = page.getByRole('region', { name: 'Audio player' });
    const grip = player.getByRole('slider', { name: 'Player size' });
    const close = player.getByRole('button', { name: 'Close reader' });
    await expect(player.locator('.dock-actions')).toHaveCSS('opacity', '1');
    await expect(grip).toHaveCSS('pointer-events', 'auto');
    await close.tap();
    await expect(page.getByRole('dialog', { name: 'Close reader?' })).toBeVisible();
  });
});
