// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the installed app's navigation layout in the Chromium engine.
 * Scope: Real page history, nested Settings location, and sidebar collapse persistence.
 * Does NOT belong: Windows pointer drag, resizing, or native window commands (desktop tests).
 */
import { expect, test } from '@playwright/test';

test('desktop history revisits exact routes and the collapsed sidebar stays navigable', async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, '__TTSNATIVE_DESKTOP__', { value: true }),
  );
  await page.goto('/library?source=history');
  const history = page.getByRole('navigation', { name: 'Page history' });
  const back = history.getByRole('button', { name: 'Go back' });
  const forward = history.getByRole('button', { name: 'Go forward' });
  await expect(back).toBeDisabled();
  await expect(forward).toBeDisabled();

  const sidebar = page.getByRole('navigation', { name: 'Main' }).first();
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await sidebar.getByRole('link', { name: 'Settings' }).click();
  await page
    .getByRole('navigation', { name: 'Settings sections' })
    .getByText('Playback', { exact: true })
    .click();
  await expect(page).toHaveURL(/\/settings#playback$/);
  await back.click();
  await expect(page).toHaveURL(/\/settings$/);
  await back.click();
  await expect(page).toHaveURL(/\/library\?source=history$/);
  await forward.click();
  await forward.click();
  await expect(page).toHaveURL(/\/settings#playback$/);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  await expect(sidebar.getByRole('link', { name: 'Settings' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});
