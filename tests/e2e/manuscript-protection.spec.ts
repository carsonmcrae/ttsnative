// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise automatic external manuscript protection with a real browser and server.
 * Scope: Saved revision protection, archive recovery, formatting and chapter-order fidelity.
 * Does NOT belong: Exercising installers or accessing anyone's working library.
 */
import { expect, test } from '@playwright/test';
import { seriousViolations } from './helpers';

test('protects a composed manuscript and recovers a previous draft as a separate book', async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const title = `The Lantern Ledger — attempt ${testInfo.retry + 1}`;
  const author = 'Synthetic Author';
  const firstText = 'Mara recorded a **bright light** in the north tower.';
  const secondText = 'At dusk, the *harbor master* set out for the point.';
  await page.goto('/write');
  await page.getByRole('button', { name: 'New manuscript' }).click();
  await page.getByRole('dialog', { name: 'New manuscript' }).getByLabel('Title').fill(title);
  await page.getByRole('button', { name: 'Create manuscript' }).click();
  await expect(page).toHaveURL(/\/write\/[0-9a-f]{32}$/);
  const originalUrl = page.url();

  await page.getByLabel('Author (optional)').fill(author);
  await page.getByRole('checkbox', { name: 'Autosave' }).uncheck();
  await page.getByLabel('Chapter title').fill('The North Tower');
  await page.getByRole('button', { name: 'Markdown source', exact: true }).click();
  const chapter = page.getByRole('textbox', { name: 'Chapter text' });
  await chapter.fill(firstText);
  await page.getByRole('button', { name: 'Open writing workspace' }).click();
  await expect(chapter).toHaveValue(firstText);
  await page.getByRole('button', { name: 'Add chapter', exact: true }).click();
  await page.getByLabel('Chapter title').fill('The Crossing');
  await page.getByRole('button', { name: 'Markdown source', exact: true }).click();
  await chapter.fill(secondText);
  await page.getByRole('button', { name: 'Move chapter up' }).click();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('External backup current')).toBeVisible({ timeout: 45_000 });
  expect(await seriousViolations(page)).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('book-composer.png') });

  await page.getByRole('button', { name: 'Remove chapter' }).click();
  await page
    .getByRole('dialog', { name: 'Remove this chapter?' })
    .getByRole('button', {
      name: 'Remove chapter',
    })
    .click();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.')).toBeVisible();
  await page.goto('/settings#backup-recovery');
  const protection = page.getByRole('region', { name: 'Manuscript protection' });
  await expect(protection.getByRole('checkbox')).toBeChecked();
  await protection.getByRole('button', { name: 'Show folder backups' }).click();
  const earlier = protection
    .getByRole('listitem')
    .filter({ hasText: title })
    .filter({ hasText: '2 chapters' });
  await expect(earlier).toContainText(title);
  await page.screenshot({ path: testInfo.outputPath('manuscript-protection.png') });
  await earlier.getByRole('button', { name: 'Review recovery' }).click();
  const recovery = page.getByRole('dialog', { name: 'Recover this manuscript?' });
  await expect(recovery).toContainText(author);
  await recovery.evaluate(async (dialog) => {
    await Promise.all(
      dialog.getAnimations({ subtree: true }).map((animation) => animation.finished),
    );
  });
  expect(await seriousViolations(page)).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('manuscript-recovery.png') });
  await recovery.getByRole('button', { name: 'Recover manuscript' }).click();
  await protection.getByRole('link', { name: `Open ${title} (recovered)`, exact: true }).click();
  await expect(page).not.toHaveURL(originalUrl);
  await expect(page.getByLabel('Author (optional)')).toHaveValue(author);

  const manuscriptId = new URL(page.url()).pathname.split('/').at(-1)!;
  const response = await page.request.get('/api/manuscripts/' + manuscriptId);
  expect(response.ok()).toBe(true);
  expect(await response.json()).toMatchObject({
    author,
    chapters: [
      { title: 'The Crossing', text: secondText },
      { title: 'The North Tower', text: firstText },
    ],
  });
});
