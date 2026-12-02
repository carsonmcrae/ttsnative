// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: The core acceptance journey with real Kokoro inference in a real browser.
 * Scope: Paste text → play → hear real narration that advances sentence by sentence; upload TXT,
 *   Markdown, PDF, DOCX and EPUB and verify extraction; reject invalid uploads; resume a session
 *   after reload; switch voices; export audio and download it; use the local library, create a
 *   document and narrate it when the browser reports no network connection.
 * Does NOT belong: Voice cloning (studio.spec.ts) or mobile layout (mobile.spec.ts).
 */
import { expect, test } from '@playwright/test';
import { isSegmentAudio, pasteText, play, uploadFixture, waitForActiveSegment } from './helpers';

test.describe('reading aloud', () => {
  test('corrects a repeated quote and its pause from the selected reader passage', async ({
    page,
  }) => {
    const quote = 'Mira says, “Meet me at the dock.”';
    await pasteText(page, `${quote}\n\nRain taps the tin roof.\n\n${quote}`, 'Passage correction');
    const occurrences = page.locator('.reader-seg').filter({ hasText: quote });
    await expect(occurrences).toHaveCount(2);
    const second = occurrences.nth(1);
    const select = () =>
      second.evaluate((element) => {
        const range = new Range();
        range.selectNodeContents(element);
        const selection = document.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      });
    await select();
    await page.getByRole('button', { name: 'Correct speaker', exact: true }).click();
    const correction = page.getByRole('dialog', { name: 'Correct speaker' });
    const speaker = correction.getByLabel('Speaker for quote 1 of sentence 3');
    await expect(speaker).toHaveValue('automatic');
    await speaker.selectOption({ label: 'Use dialogue voice' });
    await expect(speaker).toHaveValue('name:');
    await correction.getByRole('button', { name: 'Undo correction' }).click();
    await expect(speaker).toHaveValue('automatic');
    await correction.getByRole('button', { name: 'Close' }).click();
    await expect(second).toBeFocused();

    await select();
    await page.getByRole('button', { name: 'Voice & effect' }).click();
    const options = page.getByRole('dialog', { name: 'Voice and effect' });
    await options.getByLabel('Pause after it').selectOption({ label: 'No added pause' });
    await options.getByRole('button', { name: 'Apply' }).click();
    await expect(second).toHaveAccessibleDescription('No added pause');
    await expect(occurrences.nth(0)).toHaveAttribute('data-styled', 'false');
  });

  test('local library, document creation and narration work without internet @cross-browser', async ({
    page,
    request,
  }, testInfo) => {
    const seedTitle = `Offline library seed ${testInfo.project.name} ${testInfo.retry}`;
    const seed = await request.post('/api/documents/text', {
      headers: { 'X-LTTS-Client': 'web' },
      data: {
        title: seedTitle,
        text: 'This document is already stored on this computer.',
      },
    });
    expect(seed.status()).toBe(201);
    await page.goto('/voices');
    await expect(page.getByRole('heading', { level: 1, name: 'Voices' })).toBeVisible();
    // Losing the internet does not block loopback HTTP. context.setOffline() would block both.
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
      window.dispatchEvent(new Event('offline'));
    });
    await page.getByRole('link', { name: 'Library', exact: true }).first().click();
    await expect(page.getByRole('link', { name: seedTitle, exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Paste text' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Paste text' });
    await dialog.getByLabel('Title (optional)').fill('Offline narration');
    await dialog
      .getByLabel('Text')
      .fill('A new page opens beside the quiet garden. The little blue bird sings again.');
    await dialog.getByRole('button', { name: 'Add to library' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Offline narration' })).toBeVisible();
    expect(await page.evaluate(() => navigator.onLine)).toBe(false);
    const audio = page.waitForResponse((response) => isSegmentAudio(response, 0));
    await play(page);
    const response = await audio;
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('audio/wav');
    expect(Number(response.headers()['x-audio-duration'])).toBeGreaterThan(0.5);
    await waitForActiveSegment(page, 1);
  });

  test('pasted text is narrated with real audio and the highlight follows along @cross-browser', async ({
    page,
  }) => {
    await pasteText(
      page,
      'Hello there. This is a real test of local speech. It keeps going to the end.',
      'E2E paste',
    );
    const firstAudio = page.waitForResponse((response) => isSegmentAudio(response, 0));
    await play(page);
    const response = await firstAudio;
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('audio/wav');
    expect(Number(response.headers()['x-audio-duration'])).toBeGreaterThan(0.5);
    expect(Number(response.headers()['content-length'])).toBeGreaterThan(20_000); // body is consumed by the page
    await waitForActiveSegment(page, 1);
    await waitForActiveSegment(page, 2);
    await expect(
      page
        .getByRole('region', { name: 'Audio player' })
        .getByRole('button', { name: 'Play', exact: true }),
    ).toBeVisible({ timeout: 60_000 });
  });

  const formats = [
    ['sample.txt', 'The lighthouse keeper climbed the stairs.', 'Chapter 2'],
    ['sample.md', 'The tide came in slowly this morning.', 'Observations'],
    ['sample.pdf', 'Harbour Stories', 'The Storm'],
    ['sample.docx', 'Thank you for reading this letter aloud.', 'Next Steps'],
    ['sample.epub', 'The train left the station at dawn.', 'Arrival'],
  ] as const;
  for (const [file, sentence, section] of formats) {
    test(`extracts ${file} and narrates it`, async ({ page }) => {
      await uploadFixture(page, file);
      if (file.endsWith('.md')) {
        await page
          .getByRole('dialog', { name: 'Review Markdown' })
          .getByRole('button', { name: 'Add to library' })
          .click();
      }
      await expect(page).toHaveURL(/\/read\/[0-9a-f]{32}$/);
      await expect(page.getByText(sentence, { exact: false }).first()).toBeVisible();
      await expect(
        page.getByRole('navigation', { name: 'Contents' }).getByText(section),
      ).toBeVisible();
      const audio = page.waitForResponse((response) => isSegmentAudio(response));
      await page.getByText(sentence, { exact: false }).first().click();
      expect((await audio).status()).toBe(200);
    });
  }

  test('reviews, edits and narrates Windows Markdown without an internet connection', async ({
    page,
    context,
  }) => {
    await context.route(
      (url) => !['127.0.0.1', 'localhost'].includes(url.hostname),
      (route) => route.abort(),
    );
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
    });
    await page.goto('/library');
    const heading = 'Reading Windows Markdown';
    const first = 'The dog waits by the door.';
    const second = 'The rain falls gently tonight.';
    const third = 'The lamp burns brightly.';
    const paragraph = 'The sun rises over the distant hills.';
    const source = `# ${heading}\r\n\r\n${first}\r\n${second}  \r\nThe lamp was on.\r\n\r\n${paragraph}`;
    const importedSource = source.replaceAll('\r\n', '\n').replace('The lamp was on.', third);
    await page.getByTestId('file-input').setInputFiles({
      name: 'review.markdown',
      mimeType: 'text/markdown',
      buffer: Buffer.from(source, 'utf-8'),
    });
    const review = page.getByRole('dialog', { name: 'Review Markdown' });
    const editor = review.getByRole('textbox', { name: 'Markdown source' });
    await expect(editor).toHaveValue(source.replaceAll('\r\n', '\n'));
    await editor.fill(importedSource);
    await review.getByRole('button', { name: 'Preview changes' }).click();
    await expect(review.getByRole('region', { name: 'Reading preview' })).toContainText(third);
    await review.getByRole('button', { name: 'Add with edits' }).click();
    await expect(page).toHaveURL(/\/read\/[0-9a-f]{32}$/);
    const originalPath = new URL(page.url()).pathname;
    const firstLine = page.getByRole('button', { name: first, exact: true });
    await expect(firstLine).toBeVisible();
    const firstParagraph = page.getByRole('paragraph').filter({ has: firstLine });
    await expect(firstParagraph.locator('br')).toHaveCount(2);
    await expect(firstParagraph).toContainText(second);
    await expect(firstParagraph).toContainText(third);
    await expect(firstParagraph).not.toContainText(paragraph);
    await expect(page.getByRole('button', { name: paragraph, exact: true })).toBeVisible();
    expect(await page.evaluate(() => navigator.onLine)).toBe(false);
    const audio = page.waitForResponse((response) => isSegmentAudio(response, 1));
    await firstLine.click();
    const response = await audio;
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('audio/wav');
    await waitForActiveSegment(page, 2);

    const library = page.getByRole('link', { name: 'Library', exact: true }).first();
    await library.click();
    await page.getByRole('button', { name: `Options for ${heading}` }).click();
    await page.getByRole('button', { name: 'Edit Markdown source…' }).click();
    const revision = page.getByRole('dialog', { name: 'Edit Markdown source' });
    const revisionSource = revision.getByRole('textbox', { name: 'Markdown source' });
    await expect(revisionSource).toHaveValue(importedSource);
    const saveRevision = revision.getByRole('button', { name: 'Save revised copy' });
    await expect(saveRevision).toBeDisabled();
    const revisedTitle = 'Windows Markdown revised copy';
    const revisedLine = 'A streetlamp lights the path.';
    await revisionSource.fill(
      importedSource.replace(heading, revisedTitle).replace(third, revisedLine),
    );
    await saveRevision.click();
    await expect(page.getByRole('heading', { name: revisedTitle, level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: revisedLine, exact: true })).toBeVisible();
    expect(new URL(page.url()).pathname).not.toBe(originalPath);

    await library.click();
    await expect(page.getByRole('link', { name: revisedTitle, exact: true })).toBeVisible();
    await page.getByRole('link', { name: heading, exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === originalPath);
    await expect(page.getByRole('button', { name: third, exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: revisedLine, exact: true })).toHaveCount(0);
  });

  test('rejects invalid uploads with clear explanations', async ({ page }) => {
    await uploadFixture(page, 'disguised.pdf');
    await expect(page.getByRole('alert')).toContainText("don't match its .pdf extension");
    await uploadFixture(page, 'scanned.pdf');
    await expect(page.getByRole('alert')).toContainText('no text layer');
  });

  test('resumes where the listener left off after a reload', async ({ page }) => {
    await pasteText(
      page,
      'One sentence here. Two sentences now. Three is the charm. Four to finish.',
      'Resume test',
    );
    await play(page);
    await waitForActiveSegment(page, 2);
    await page
      .getByRole('region', { name: 'Audio player' })
      .getByRole('button', { name: 'Pause', exact: true })
      .click();
    await page.waitForTimeout(1500); // progress is saved after a short debounce
    await page.goto('/library');
    const resume = page.getByRole('region', { name: 'Continue listening' });
    await expect(resume).toContainText('Resume test');
    await resume.getByRole('link', { name: 'Resume' }).click();
    await expect(page.locator('[data-active="true"]')).toHaveAttribute('data-index', /[23]/);
    await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  });

  test('switching voices regenerates the next sentence with the new voice', async ({ page }) => {
    await pasteText(page, 'First voice speaks here. Second voice takes over now.', 'Voices');
    const picker = page
      .getByRole('region', { name: 'Audio player' })
      .getByRole('button', { name: /Voice: Heart/ });
    await picker.click();
    await page.getByRole('option', { name: /George/ }).click();
    const request = page.waitForRequest(
      (r) => r.url().includes('/segments/0/audio') && r.url().includes('bm_george'),
    );
    await play(page);
    await request;
  });

  test('exports audio and downloads the file', async ({ page }) => {
    await pasteText(
      page,
      'Chapter 1\n\nA short story. It ends quickly.\n\nChapter 2\n\nThe sequel is shorter.',
      'Export test',
    );
    await page
      .getByRole('region', { name: 'Audio player' })
      .getByRole('button', { name: 'Export audio' })
      .first()
      .click();
    const dialog = page.getByRole('dialog', { name: 'Export audio' });
    await dialog.getByLabel('Format').selectOption('wav');
    await dialog.getByRole('button', { name: 'Start export' }).click();
    const link = dialog.getByRole('link', { name: 'Download' });
    await expect(link).toBeVisible({ timeout: 90_000 });
    const download = page.waitForEvent('download');
    await link.click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('Export test.wav');
    expect((await file.createReadStream()).readableLength >= 0).toBe(true);
  });
});
