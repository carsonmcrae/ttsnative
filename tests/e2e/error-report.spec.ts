// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the user-controlled bug-report link in the browser.
 * Scope: Redacted draft parameters, outbound navigation on activation and local recovery offline.
 * Does NOT belong: Filing an issue or testing a connected GitHub account or physical phone.
 */
import { expect, test } from '@playwright/test';
import { pasteText } from './helpers';

test.use({ serviceWorkers: 'block' });

const reference = 'TTS-0123456789abcdef';
const sensitive = [
  'Synthetic private document title',
  'Synthetic confidential manuscript excerpt.',
  'synthetic-voice-recording.wav',
  'Synthetic private voice transcript',
  'C:/Users/SyntheticPerson/private-workspace',
  'http://192.0.2.18:8770',
  'synthetic-pairing-credential',
  'synthetic-api-key',
  'synthetic-auth-token',
  'synthetic-external-service-secret',
  'synthetic-private-development-branch',
];

for (const suffix of ['', ' @mobile']) {
  test(
    'opens a redacted GitHub draft by choice and keeps Retry available' + suffix,
    async ({ page, context, baseURL }) => {
      const github = 'https://github.com';
      const outgoing: string[] = [];
      context.on('request', (request) => {
        const origin = new URL(request.url()).origin;
        if (origin !== baseURL) outgoing.push(origin);
      });
      // Simulate GitHub being unavailable. A background request would still be observed by the test.
      await context.route(`${github}/**`, (route) => route.abort('internetdisconnected'));
      let localFailure = true;
      const ignoredText = (url: URL) =>
        /^\/api\/documents\/[^/]+\/ignored-text$/.test(url.pathname);
      await context.route(ignoredText, async (route) => {
        if (!localFailure) {
          await route.continue();
          return;
        }
        await route.fulfill({
          status: 503,
          headers: { 'X-Error-ID': reference },
          json: { error: { code: 'unavailable', message: sensitive.join(' | ') } },
        });
      });
      await pasteText(page, sensitive[1]!, sensitive[0]!);

      const alert = page.getByRole('alert').filter({ hasText: 'Ignored text could not be loaded' });
      const retry = alert.getByRole('button', { name: 'Retry' });
      const report = alert.getByRole('link', { name: 'Report on GitHub' });
      await expect(alert).toContainText(reference);
      await expect(retry).toBeEnabled();
      await expect(report).toBeVisible();
      await expect(report).toHaveAttribute('target', '_blank');
      await expect(report).toHaveAttribute('rel', 'noopener noreferrer');
      expect(outgoing).toEqual([]);

      const newTab = context.waitForEvent('page');
      const draftNavigation = context.waitForEvent('request', (request) =>
        request.url().startsWith(github + '/'),
      );
      await report.click();
      const [popup, navigation] = await Promise.all([newTab, draftNavigation]);
      const url = new URL(navigation.url());
      expect(navigation.method()).toBe('GET');
      expect(await navigation.headerValue('referer')).toBeNull();
      expect(url.pathname).toBe('/carsonmcrae/ttsnative/issues/new');
      expect(Object.fromEntries(url.searchParams)).toEqual({
        template: 'bug_report.yml',
        title: 'Application error ' + reference,
        version: expect.stringMatching(/^(?:\d+\.\d+\.\d+(?:-dev\.\d+)?|dev)$/),
        diagnostics: `Error ID: ${reference}\nArea: http\nCode: http_503`,
      });
      expect(url.searchParams.has('what')).toBe(false);
      const draftContents = [...url.searchParams.values()].join('\n');
      for (const value of sensitive) expect(draftContents).not.toContain(value);
      expect(outgoing).toEqual([github]);

      await popup.close();
      localFailure = false;
      await retry.click();
      await expect(alert).toHaveCount(0);
    },
  );
}
