// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify section summaries, passage jumps, and individual dialogue corrections.
 * Scope: The curated cast and sound summary in Sherlock Holmes and Cast Review for imported text.
 * Does NOT belong: Dialogue parser unit tests or the installed Windows shell.
 */
import { expect, test } from '@playwright/test';
import { pasteText } from './helpers';

test('reader titles and mixer controls fit narrow and enlarged layouts', async ({ page }) => {
  const title = 'NorthHarborLighthouseJournal_FirstEdition_ConservationTranscript_1898to1900';
  await page.setViewportSize({ width: 320, height: 600 });
  await pasteText(page, 'Mara recorded the wind and the tides before lighting the lantern.', title);
  const heading = page.getByRole('heading', { level: 1, name: title, exact: true });
  const header = page.locator('header').filter({ has: heading });
  const search = header.getByRole('button', { name: 'Search this document' });
  const titleFits = () =>
    heading.evaluate((element) => element.scrollWidth <= element.clientWidth + 1);

  await expect.poll(titleFits).toBe(true);
  expect((await heading.boundingBox())!.width).toBeGreaterThan(250);
  expect((await search.boundingBox())!.y).toBeGreaterThan((await heading.boundingBox())!.y);

  const player = page.getByRole('region', { name: 'Audio player' });
  const trigger = player.getByRole('button', { name: 'Audio mixer', exact: true });
  await trigger.click();
  const mixer = page.getByRole('dialog', { name: 'Audio mixer' });
  await expect(mixer).toBeInViewport({ ratio: 1 });
  for (const control of [
    mixer.getByRole('slider', { name: 'Narration volume' }),
    mixer.getByRole('switch', { name: 'Background music' }),
    mixer.getByRole('button', { name: 'Browse' }),
    mixer.getByRole('switch', { name: 'Sound effects' }),
    mixer.getByRole('link', { name: 'Manage imported music and effects' }),
  ]) {
    await control.scrollIntoViewIfNeeded();
    await expect(control).toBeInViewport({ ratio: 0.95 });
  }
  await page.keyboard.press('Escape');
  await expect(mixer).toBeHidden();
  await expect(trigger).toBeFocused();

  await page.setViewportSize({ width: 1280, height: 600 });
  await expect.poll(titleFits).toBe(true);
  expect((await search.boundingBox())!.x).toBeGreaterThan((await heading.boundingBox())!.x);

  await page.setViewportSize({ width: 640, height: 600 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '20px';
  });
  await page.getByText('Reading settings', { exact: true }).click();
  const sectionHeading = page.getByRole('heading', { name: `This section · ${title}` });
  await expect(sectionHeading).toBeVisible();
  await expect
    .poll(() =>
      sectionHeading.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
    )
    .toBe(true);
});

test('long section titles keep both page controls inside a phone viewport', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 320, height: 600 });
  const chapters = [
    'Lights on the Harbor and the Long Walk to the Lighthouse',
    'A Letter from the Northern Ferry and an Unexpected Discovery',
    'Fog on the Bar and the Search for a Missing Boat',
  ] as const;
  const response = await request.post('/api/documents/upload', {
    headers: { 'X-LTTS-Client': 'web', 'Content-Type': 'text/markdown' },
    params: { filename: 'Harbor Lighthouse Field Notes.md' },
    data: chapters
      .map((title) => `# ${title}\n\nMara crossed the empty dock before dawn.`)
      .join('\n\n'),
  });
  expect(response.ok()).toBe(true);
  const { id } = (await response.json()) as { id: string };

  await page.goto(`/read/${id}`);
  await page.getByRole('button', { name: 'Contents', exact: true }).click();
  const contents = page.getByRole('dialog', { name: 'Contents' });
  await contents.getByRole('button', { name: new RegExp(chapters[1]) }).click();
  const pager = page.getByRole('navigation', { name: 'Section navigation' });
  await pager.scrollIntoViewIfNeeded();
  await expect(pager.getByRole('button', { name: chapters[0] })).toBeInViewport({ ratio: 0.98 });
  const next = pager.getByRole('button', { name: chapters[2] });
  await expect(next).toBeInViewport({ ratio: 0.98 });
  await next.click();
  await expect(pager.getByRole('button', { name: chapters[1] })).toBeVisible();
});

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
