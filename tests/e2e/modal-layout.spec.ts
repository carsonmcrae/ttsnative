// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Prevent long update notes from being squeezed into a compact confirmation.
 * Scope: Responsive update notice and dialog, scrollable notes, and visible actions in Chromium.
 * Does NOT belong: Downloading or installing a Windows update.
 */
import { expect, test } from '@playwright/test';

const version = '99.0.0';
const summary = 'This update makes it easier to read, organize and export your books.';
const notes = [
  summary,
  '',
  '## Improved',
  '',
  ...Array.from({ length: 30 }, (_, index) =>
    [
      `- Improvement ${index + 1} lets you review longer passages and their narration settings before exporting each chapter.`,
      'Open the reading view to preview the new settings and see how they affect each section.',
      'You can review your selections and make adjustments before exporting the finished recording.',
    ].join(' '),
  ),
].join('\n');

test('long update notes use desktop width and keep actions visible at narrow widths', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(
    ({ version, notes }) => {
      Object.defineProperty(window, '__TTSNATIVE_DESKTOP__', { value: true });
      Object.defineProperty(window, '__TAURI_INTERNALS__', {
        value: {
          invoke: async (command: string) => {
            if (command === 'update_check') {
              return { status: 'available', update: { version, notes, date: null } };
            }
            if (command === 'desktop_info') {
              return { updates: 'app' };
            }
            return undefined;
          },
        },
      });
    },
    { version, notes },
  );

  await page.goto('/library');
  const notice = page.getByRole('region', { name: 'Update available' });
  await expect(notice.getByRole('listitem')).toHaveCount(3);
  await notice.getByRole('button', { name: 'View release notes' }).click();
  const dialog = page.getByRole('dialog', { name: `TTSNative ${version} is available` });
  await expect(dialog.getByText(summary)).toBeVisible();
  const install = dialog.getByRole('button', { name: 'Install and restart' });
  const dismiss = dialog.getByRole('button', { name: 'Not now' });
  const releaseNotes = dialog.getByRole('article');
  const releasePage = releaseNotes.getByRole('link', { name: 'Release page on GitHub' });

  await expect.poll(async () => (await dialog.boundingBox())?.width ?? 0).toBeGreaterThan(800);
  for (const width of [1280, 640, 320]) {
    await page.setViewportSize({ width, height: 720 });
    const box = await dialog.boundingBox();
    if (!box) throw new Error('Cannot measure the update dialog');
    const gutter = width >= 640 ? 16 : 0;
    expect(box.x).toBeGreaterThanOrEqual(gutter - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(width - gutter + 1);
    await expect(install).toBeInViewport({ ratio: 1 });
    await expect(dismiss).toBeInViewport({ ratio: 1 });
    await expect(releasePage).not.toBeInViewport();
    await releasePage.scrollIntoViewIfNeeded();
    await expect(releasePage).toBeInViewport();
    await expect(install).toBeInViewport({ ratio: 1 });
    await dialog.getByRole('link', { name: 'Back up first' }).scrollIntoViewIfNeeded();
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.setViewportSize({ width: 320, height: 600 });
  await expect(notice.getByRole('listitem')).toHaveCount(0);
  await expect(notice.getByRole('button', { name: 'View release notes' })).toBeInViewport({
    ratio: 1,
  });
  await expect(notice.getByRole('button', { name: 'Remind me later' })).toBeInViewport({
    ratio: 1,
  });
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeInViewport({ ratio: 1 });
  await expect
    .poll(async () => (await page.getByRole('main').boundingBox())?.height ?? 0)
    .toBeGreaterThan(200);
  const update = notice.getByRole('button', { name: 'Update now' });
  await update.press('Enter');
  await expect(install).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(update).toBeFocused();
});
