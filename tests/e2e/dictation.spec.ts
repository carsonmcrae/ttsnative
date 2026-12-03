// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify text insertion in Simple TTS and both Writing Desk editing modes.
 * Scope: A fake on-device recognizer and save-before-navigation.
 * Does NOT belong: Microphone setup, language installation, or speech recognition accuracy.
 */
import { expect, test } from '@playwright/test';

test('dictation inserts final on-device text in Simple TTS and a manuscript chapter', async ({
  page,
}) => {
  await page.addInitScript(() => {
    class Recognition extends EventTarget {
      static async available(options: { processLocally: boolean }) {
        return options.processLocally ? 'available' : 'unavailable';
      }
      processLocally = false;
      start() {
        if (!this.processLocally) throw new Error('Expected on-device dictation');
        setTimeout(() => {
          const result = { isFinal: true, 0: { transcript: 'A dictated sentence.' } };
          this.dispatchEvent(
            Object.assign(new Event('result'), { resultIndex: 0, results: [result] }),
          );
        }, 0);
      }
      stop() {
        this.dispatchEvent(new Event('end'));
      }
      abort() {
        this.stop();
      }
    }
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: Recognition });
  });

  await page.goto('/simple-tts');
  await page.getByRole('textbox', { name: 'Text to read' }).fill('Existing line.  \n');
  await page.getByRole('button', { name: 'Dictate', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Text to read' })).toHaveValue(
    'Existing line.  \nA dictated sentence.',
  );
  await page.getByRole('button', { name: 'Stop dictation' }).click();

  await page.goto('/write');
  await page.getByRole('button', { name: 'New manuscript' }).click();
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Dictation test');
  await page.getByRole('button', { name: 'Create manuscript' }).click();
  await page.getByRole('checkbox', { name: 'Autosave' }).uncheck();
  await page.getByRole('button', { name: 'Dictate', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Chapter text' })).toHaveText(
    'A dictated sentence.',
  );
  await page.getByRole('button', { name: 'Stop dictation' }).click();
  await page.getByRole('button', { name: 'Markdown source', exact: true }).click();
  const source = page.getByRole('textbox', { name: 'Chapter text' });
  await source.fill('Another line.\n');
  await page.getByRole('button', { name: 'Dictate', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Chapter text' })).toHaveValue(
    'Another line.\nA dictated sentence.',
  );
  await page.getByRole('button', { name: 'Stop dictation' }).click();
  await page
    .getByRole('navigation', { name: 'Main', exact: true })
    .getByRole('link', { name: 'Simple TTS' })
    .click();
  await page.getByRole('button', { name: 'Save and leave' }).click();
  await expect(page).toHaveURL(/simple-tts$/);
});
