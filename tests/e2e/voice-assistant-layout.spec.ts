// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep long voice filenames and Assistant proposals readable on narrow screens.
 * Scope: Voice package preview, nested approval, horizontal reflow, and launcher focus restoration.
 * Does NOT belong: Real voice imports, local model inference, or recording.
 */
import { expect, test } from '@playwright/test';

const longName = 'NorthSeaFerryNarrationProject_'.repeat(6);

test.use({ viewport: { width: 320, height: 600 }, colorScheme: 'dark' });

function fitsHorizontally(node: Element) {
  return node.scrollWidth <= node.clientWidth;
}

test('the voice import dialog wraps long file and creator names', async ({ page }) => {
  await page.route('**/api/voice-profiles/import/preview', (route) =>
    route.fulfill({
      json: {
        name: 'North Sea ferry narrator',
        creator: longName,
        kind: 'studio',
        sizeBytes: 2_400_000,
        styles: ['question', 'calm'],
      },
    }),
  );
  await page.goto('/studio');
  await page.getByRole('button', { name: 'Import a voice', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Import a voice' });
  const filename = longName + '.ttsvoice';
  await dialog.getByTestId('voice-import-input').setInputFiles({
    name: filename,
    mimeType: 'application/zip',
    buffer: Buffer.from('voice package preview fixture'),
  });
  const preview = dialog.getByRole('region', { name: 'Voice file' });
  await expect(preview.getByText(`By ${longName}`)).toBeVisible();
  expect(await dialog.getByText(filename).evaluate(fitsHorizontally)).toBe(true);
  expect(await preview.evaluate(fitsHorizontally)).toBe(true);
  await expect(dialog.getByRole('button', { name: 'Import voice' })).toBeInViewport({ ratio: 1 });
});

test('the Assistant wraps proposed text and returns focus when closed', async ({ page }) => {
  await page.route('**/api/local-assistant/commands', (route) =>
    route.fulfill({
      json: {
        content: 'Review the proposed manuscript title.',
        proposals: [
          {
            ticket: 'a'.repeat(64),
            title: 'Rename manuscript',
            tool: 'rename_manuscript',
            preview: longName,
          },
        ],
      },
    }),
  );
  await page.route('**/api/local-assistant/commands/decision', (route) =>
    route.fulfill({ json: { content: 'Declined.' } }),
  );
  await page.goto('/library');
  const launcher = page.getByRole('button', { name: 'TTSNative Assistant' });
  await launcher.press('Enter');
  const assistant = page.getByRole('dialog', { name: 'TTSNative Assistant' });
  await assistant.getByRole('textbox', { name: 'Ask the assistant' }).fill('Rename my manuscript');
  await assistant.getByRole('button', { name: 'Send', exact: true }).click();
  const preview = assistant.getByText(longName, { exact: true });
  await expect(preview).toBeVisible();
  expect(await preview.evaluate(fitsHorizontally)).toBe(true);
  await assistant.getByRole('button', { name: 'Review action' }).click();
  const confirmation = page.getByRole('dialog', { name: 'Rename manuscript' });
  const proposal = confirmation.getByText(longName, { exact: true });
  await expect(proposal).toBeVisible();
  expect(await proposal.evaluate(fitsHorizontally)).toBe(true);
  await confirmation.getByRole('button', { name: 'Decline action' }).click();
  await expect(confirmation).toBeHidden();
  await expect(assistant.getByRole('heading', { name: 'TTSNative Assistant' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(launcher).toBeFocused();
});
