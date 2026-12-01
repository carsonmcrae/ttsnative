// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify live section summaries and passage jumps with the bundled Sherlock Holmes EPUB.
 * Scope: The curated cast and sound summary in the first and last sections of the real book.
 * Does NOT belong: Dialogue parser unit tests or the installed Windows shell.
 */
import { expect, test } from '@playwright/test';

test('Sherlock Holmes shows the current cast and jumps to its actual dialogue', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/explore');
  const book = page
    .getByRole('region', { name: 'Featured experiences' })
    .getByRole('listitem')
    .filter({
      has: page.getByRole('heading', { name: 'The Adventures of Sherlock Holmes', exact: true }),
    });
  await book.getByRole('button', { name: /^(Read|Continue)$/ }).click();
  await expect(page).toHaveURL(/\/read\//);

  const sections = page
    .getByRole('navigation', { name: 'Contents', exact: true })
    .getByRole('button');
  const experience = page.getByRole('region', { name: 'Reading experience' });
  await expect(sections).toHaveCount(12);
  await sections.first().click();
  await experience.getByText('Reading settings', { exact: true }).click();
  await experience
    .getByRole('group', { name: 'Reading experience' })
    .getByText('Immersive', { exact: true })
    .click();
  await expect(experience.getByRole('status', { name: 'Reading mode' })).toHaveText('');

  const summary = experience.getByRole('region', { name: /^This section/ });
  const characters = summary.getByRole('list', { name: 'Characters in this section' });
  await expect(summary).toHaveAccessibleName(/A Scandal in Bohemia/);
  await expect(characters.getByRole('button').first()).toBeVisible();
  const firstCast = await characters.getByRole('button').allTextContents();
  await testInfo.attach('first-section', {
    body: await summary.screenshot(),
    contentType: 'image/png',
  });

  await sections.last().click();
  await expect(summary).toHaveAccessibleName(/Copper Beeches/);
  const character = characters.getByRole('button').first();
  await expect(character).toBeVisible();
  expect(await characters.getByRole('button').allTextContents()).not.toEqual(firstCast);
  await expect(summary.getByRole('heading', { name: /^Sound effects/ })).toBeVisible();
  await character.click();
  const occurrence = summary
    .getByRole('list', { name: / dialogue$/ })
    .getByRole('button')
    .first();
  const dialogue = await occurrence.locator('span').last().innerText();
  expect(dialogue.trim()).not.toBe('');
  await testInfo.attach('last-section', {
    body: await summary.screenshot(),
    contentType: 'image/png',
  });
  await occurrence.click();
  await expect(page.locator('.reader-seg:focus')).toContainText(dialogue);
});
