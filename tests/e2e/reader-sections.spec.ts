// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify section summaries, passage jumps, and individual dialogue corrections.
 * Scope: The curated cast and sound summary in Sherlock Holmes and Cast Review for imported text.
 * Does NOT belong: Dialogue parser unit tests or the installed Windows shell.
 */
import { expect, test } from '@playwright/test';
import { pasteText } from './helpers';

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

test('a speaker correction applies to one quote and can be cleared after reopening the review', async ({
  page,
}) => {
  await pasteText(page, '“No,” Ada says, and Mara replies, “Wait.”', 'Quote correction');
  const cast = () => page.getByRole('button', { name: 'Voices & effects' }).click();
  await cast();
  const dialog = page.getByRole('dialog', { name: 'Voices and effects' });
  await dialog.getByRole('button', { name: 'Review dialogue' }).click();
  const review = dialog.getByRole('region', { name: 'Review dialogue' });
  const first = review.getByLabel('Speaker for quote 1 of sentence 1');
  const second = review.getByLabel('Speaker for quote 2 of sentence 1');
  await expect(review.getByText('Detected · Ada', { exact: true })).toBeVisible();
  await expect(review.getByText('Detected · Mara', { exact: true })).toBeVisible();
  await first.selectOption('name:Mara');
  await expect(first).toHaveValue('name:Mara');
  await expect(review.getByText('Manual · Mara', { exact: true })).toBeVisible();
  await expect(second).toHaveValue('automatic');

  await page.reload();
  await cast();
  await dialog.getByRole('button', { name: 'Review dialogue' }).click();
  await expect(first).toHaveValue('name:Mara');
  await first.selectOption('automatic');
  await expect(review.getByText('Detected · Ada', { exact: true })).toBeVisible();
  await expect(review.getByText('Detected · Mara', { exact: true })).toBeVisible();
  await expect(first).toHaveValue('automatic');
});
