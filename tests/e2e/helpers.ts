// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Shared steps for end-to-end tests.
 * Scope: Placing editor carets, adding documents, starting playback, waiting for the spoken
 *   sentence to advance (proof that real audio played to its end), reading API JSON, and listing
 *   serious or critical axe (WCAG 2.2 AA) violations.
 * Does NOT belong: Assertions specific to one scenario.
 */
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Response } from '@playwright/test';
import { expect } from '@playwright/test';
import path from 'node:path';

const FIXTURES = path.join(process.cwd(), 'tests', 'fixtures', 'documents');

/** Wait for the browser to notify the editor of the new caret before sending a key.
 * A DOM selection read can already look correct while WebKit still has selectionchange queued. */
export async function placeEditorCaret(paragraph: Locator, offset: number): Promise<void> {
  await paragraph.evaluate((element, position) => {
    const text = element.firstChild;
    const selection = document.getSelection();
    if (!(text instanceof Text) || !selection) throw new Error('Expected an editable text node.');
    return new Promise<void>((resolve) => {
      function changed(event: Event) {
        const active = document.getSelection();
        if (
          !event.isTrusted ||
          !active?.isCollapsed ||
          active.anchorNode !== text ||
          active.anchorOffset !== position
        )
          return;
        document.removeEventListener('selectionchange', changed);
        resolve();
      }
      document.addEventListener('selectionchange', changed);
      // Also generate a real change if focus already left the caret at this exact position.
      selection.removeAllRanges();
      selection.collapse(text, position);
    });
  }, offset);
}

export async function pasteText(page: Page, text: string, title?: string): Promise<void> {
  await page.goto('/library');
  await page.getByRole('button', { name: 'Paste text' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Paste text' });
  if (title) await dialog.getByLabel('Title (optional)').fill(title);
  await dialog.getByLabel('Text').fill(text);
  await dialog.getByRole('button', { name: 'Add to library' }).click();
  await expect(page).toHaveURL(/\/read\/[0-9a-f]{32}$/);
}

export async function uploadFixture(page: Page, name: string): Promise<void> {
  await page.goto('/library');
  await page.getByTestId('file-input').first().setInputFiles(path.join(FIXTURES, name));
}

export function isSegmentAudio(response: Response, index?: number): boolean {
  return (
    /\/segments\/\d+\/audio/.test(response.url()) &&
    (index === undefined || response.url().includes(`/segments/${index}/audio`))
  );
}

export function expectNarrationAudio(response: Response): void {
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toBe('audio/wav');
  expect(Number(response.headers()['x-audio-duration'])).toBeGreaterThan(0.5);
}

export async function play(page: Page): Promise<void> {
  await page
    .getByRole('region', { name: 'Audio player' })
    .getByRole('button', { name: 'Play', exact: true })
    .click();
}

export async function waitForActiveSegment(
  page: Page,
  index: number,
  timeout = 60_000,
): Promise<void> {
  await expect(page.locator(`[data-index="${index}"][data-active="true"]`)).toBeVisible({
    timeout,
  });
}

/** The serious or critical WCAG 2.2 AA violations on the current page, as "rule (count)". */
export async function seriousViolations(page: Page): Promise<string[]> {
  // @axe-core/playwright bundles its own playwright-core typings; the runtime Page is compatible.
  const axePage = page as unknown as ConstructorParameters<typeof AxeBuilder>[0]['page'];
  const results = await new AxeBuilder({ page: axePage })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.nodes.length})`);
}
