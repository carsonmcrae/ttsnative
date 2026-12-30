// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Check that a word can be given exact sounds, from a familiar spelling to the narration.
 * Scope: Changing a vowel in Settings with real speech, the saved rule and its spelling for cloned voices,
 *   the reader using the new audio, IPA typed on a phone-sized screen, and accessibility of the screen.
 * Does NOT belong: Judging how a voice sounds, or cloned voices (they need a separate engine).
 */
import { expect, type Page, test } from '@playwright/test';
import {
  expectNarrationAudio,
  isSegmentAudio,
  pasteText,
  play,
  seriousViolations,
} from './helpers';

const rules = (page: Page) => page.getByRole('region', { name: 'Pronunciation' });

/** Plays the open document and returns its first sentence's audio (fetched again: a played body can't be read). */
async function narration(page: Page): Promise<Buffer> {
  const played = page.waitForResponse((response) => isSegmentAudio(response, 0));
  await play(page);
  const response = await played;
  expectNarrationAudio(response);
  const copy = await page.request.get(response.url());
  await expect(copy).toBeOK();
  return copy.body();
}

test('a name gets the vowel its author hears, in Settings and in the narration', async ({
  page,
}) => {
  await pasteText(page, 'Then Dhov walked in.', 'Exact sounds');
  const reader = page.url();
  const asWritten = await narration(page);

  await page.goto('/settings#pronunciation');
  const section = rules(page);
  await section.getByLabel('Word or name').fill('DHOV');
  await section.getByLabel('Say it as').fill('dove');
  await section.getByText('Choose the exact sounds').click();
  const vowel = section.getByLabel('Vowel 1');
  await expect(vowel).toHaveValue('ʌ'); // the bird
  await vowel.selectOption({ label: 'oh, as in go' });
  await expect(section.getByLabel('Say it as')).toHaveValue('doave');
  await expect(section.getByLabel('IPA')).toHaveValue('doʊv');
  await section.getByRole('button', { name: /^Hear exact sounds/ }).click();
  await expect(section.getByText('Playing the exact sounds.')).toBeAttached();
  expect(await seriousViolations(page)).toEqual([]);
  await section.getByRole('button', { name: 'Add word' }).click();
  await expect(section.getByRole('list', { name: 'Saved pronunciations' })).toContainText(
    'DHOV → doave /doʊv/',
  );

  await page.goto(reader);
  expect((await narration(page)).equals(asWritten)).toBe(false);
});

test('typed IPA fits a small screen and explains what is not IPA @mobile', async ({ page }) => {
  await page.goto('/settings#pronunciation');
  const section = rules(page);
  await section.getByLabel('Word or name').fill('Saoirse');
  await section.getByText('Choose the exact sounds').click();
  const ipa = section.getByLabel('IPA');
  await ipa.fill('SEER');
  await expect(section.getByText(/“S” isn't a sound the voices know/)).toBeVisible();
  await ipa.fill('/ˈsɜːrʃə/');
  await expect(section.getByLabel('Say it as')).toHaveValue('sursha');
  await expect(section.getByLabel('Stressed vowel')).toHaveValue('1');
  await section.getByText('SER-shuh').click();
  await expect(section.getByLabel('Say it as')).toHaveValue('SER-shuh');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
