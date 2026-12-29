// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: End-to-end tests for the TTSNative website (site/), built the way GitHub Pages builds it.
 * Scope: Navigation, metadata, the on-device speech demo, release history, and responsive
 *   accessibility on a website build served over loopback.
 * Does NOT belong: The app (the other specs) or the page's wording.
 */
import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, statSync } from 'node:fs';
import type { Server } from 'node:http';
import { createServer } from 'node:http';
import path from 'node:path';
import { formatDate, readReleases } from '../../scripts/lib/releases.mjs';
import { seriousViolations } from './helpers';
import { blogTests } from './site-blog';
import { guideTests } from './site-guides';
import { fakeSpeech, playbackTests } from './site-playback';

/**
 * A local build treats every finished notes file in docs/releases as released, newest first, so the
 * expectations follow the notes rather than a version written into the test.
 */
const RELEASES = readReleases().releases.filter((release) => !release.draft);
const [LATEST, OLDER] = RELEASES;
const OLDEST = RELEASES.at(-1);
if (!LATEST || !OLDER || !OLDEST)
  throw new Error('the website spec needs at least two notes files');
/** "TTSNative 2.1.0", or the name a version was released under ("Local TTS 2.0.0"). */
const nameOf = (release: { version: string; publishedAs: string | null }) =>
  `${release.publishedAs ?? 'TTSNative'} ${release.version}`;

const port = Number(process.env.LTTS_E2E_PORT ?? 8799);
const OUT = path.join(process.cwd(), '.tools', 'site-e2e-' + port);
let BASE: string;
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml',
  '.txt': 'text/plain',
};

let server: Server;

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let file = decodeURIComponent(new URL(req.url ?? '/', 'http://127.0.0.1').pathname);
    if (file.endsWith('/')) file += 'index.html';
    const full = path.join(OUT, file);
    if (!full.startsWith(OUT) || !existsSync(full) || !statSync(full).isFile()) {
      res.statusCode = 404;
      res.end();
      return;
    }
    res.setHeader('Content-Type', TYPES[path.extname(full)] ?? 'application/octet-stream');
    createReadStream(full).pipe(res);
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Website test listener has no TCP port.');
  BASE = `http://127.0.0.1:${address.port}`;
  execFileSync(process.execPath, ['scripts/site/build-site.mjs', '--out', OUT, '--base-url', BASE]);
});

test.afterAll(() => {
  server.close();
});

playbackTests(() => BASE);

test.describe('website @site @cross-browser', () => {
  test('keyboard skip and walkthrough anchors keep their destinations visible', async ({
    page,
  }) => {
    for (const width of [320, 640, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(BASE + '/features/');
      await page.keyboard.press('Tab');
      await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('main')).toBeFocused();
      await page.getByRole('link', { name: 'Walkthroughs', exact: true }).click();
      const unobscured = await page
        .getByRole('heading', { name: 'See it working' })
        .evaluate((heading) => {
          const header = document.querySelector('.top')!;
          const offset =
            getComputedStyle(header).position === 'sticky'
              ? header.getBoundingClientRect().bottom
              : 0;
          return heading.getBoundingClientRect().top >= offset;
        });
      expect(unobscured).toBe(true);
      const transcript = page.locator('summary').filter({ hasText: 'Read the transcript' }).first();
      await transcript.press('Enter');
      await expect(transcript.locator('..')).toHaveAttribute('open', '');
    }
  });

  test('calls to action reach their pages, and social links use the base URL', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto(`${BASE}/`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Free online text-to-speech');
    await page.getByRole('link', { name: 'Try your text', exact: true }).click();
    await expect(page).toHaveURL(BASE + '/#try');
    await expect(page.getByRole('region', { name: 'Browser reader' })).toBeInViewport();
    const app = page
      .getByRole('main')
      .getByRole('link', { name: 'Get the Windows app', exact: true });
    await expect(app).toHaveAttribute('href', BASE + '/install/');
    await app.click();
    await expect(page).toHaveURL(BASE + '/install/');
    await expect(page.getByRole('heading', { name: 'Install TTSNative', level: 1 })).toBeVisible();
    await page.goBack();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${BASE}/`);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      `${BASE}/media/social-preview.png`,
    );
    const sitemap = await page.request.get(`${BASE}/sitemap.xml`);
    const urls = await sitemap.text();
    expect(urls).toContain(`<loc>${BASE}/</loc>`);
    expect(urls).toContain(`<loc>${BASE}/install/</loc>`);
    expect(urls).toContain(`<loc>${BASE}/features/</loc>`);
    expect(urls).not.toContain(`<loc>${BASE}/download/</loc>`);
    const robots = await page.request.get(`${BASE}/robots.txt`);
    const rules = await robots.text();
    expect(rules).toContain('User-agent: OAI-SearchBot\nUser-agent: PerplexityBot\nAllow: /');
    expect(rules).toContain('User-agent: GPTBot\nUser-agent: Google-Extended\nDisallow: /');
    expect(rules).toContain(`Sitemap: ${BASE}/sitemap.xml`);
    expect(urls).toContain(`<loc>${BASE}/guides/</loc>`);
    expect(urls).not.toContain(`<loc>${BASE}/404.html</loc>`);
    expect(urls).not.toContain(`<loc>${BASE}/releases/</loc>`);
  });

  test('the source of the home page describes the app without executing JavaScript', async ({
    page,
  }) => {
    const response = await page.request.get(`${BASE}/`);
    expect(response.ok()).toBeTruthy();
    const html = await response.text();
    expect(html).toMatch(/<title>[^<]*Text-to-Speech[^<]*Windows[^<]*TTSNative<\/title>/i);
    expect(html).toContain('Free online text-to-speech</h1>');
    expect(html).toMatch(
      /<meta name="description" content="[^"]*browser voices[^"]*Windows 11 app for offline/i,
    );
    const data = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1];
    expect(data).toBeDefined();
    const structured = JSON.parse(data!);
    expect(structured['@graph']).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ '@type': 'WebSite', url: `${BASE}/` }),
        expect.objectContaining({
          '@type': 'SoftwareApplication',
          operatingSystem: 'Windows 11 (64-bit)',
          isAccessibleForFree: true,
          offers: expect.objectContaining({ price: 0, url: `${BASE}/install/` }),
        }),
      ]),
    );
    expect(html).not.toContain('%HOME_SUMMARY%');
  });

  test('the preview exposes Store, direct download and Git source routes', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto(`${BASE}/`);
    const options = page.getByRole('navigation', { name: 'Installation options' });
    const store = 'https://apps.microsoft.com/detail/9PP3BKBDJP9R';
    const direct = 'https://ttsnative.com/download/';
    await expect(options.getByRole('link', { name: 'Microsoft Store' })).toHaveAttribute(
      'href',
      store,
    );
    await expect(options.getByRole('link', { name: 'Run from source' })).toHaveAttribute(
      'href',
      BASE + '/install/#install',
    );
    await options.getByRole('link', { name: 'Windows downloads' }).click();
    await expect(page).toHaveURL(BASE + '/download/');
    await expect(options.getByRole('link', { name: 'Microsoft Store' })).toHaveAttribute(
      'href',
      store,
    );
    await expect(
      options.getByRole('link', { name: 'Open the public download page' }),
    ).toHaveAttribute('href', direct);
    await expect(options.getByRole('link', { name: 'Run from source' })).toHaveAttribute(
      'href',
      BASE + '/install/#install',
    );
    await page.getByRole('link', { name: 'Windows installation steps' }).click();
    await expect(page).toHaveURL(BASE + '/install/#download');
    await expect(page.getByRole('link', { name: 'Microsoft Store' })).toHaveAttribute(
      'href',
      store,
    );
    await expect(
      page.getByRole('link', { name: 'Download the Windows installer' }),
    ).toHaveAttribute('href', direct);
    await page.getByRole('link', { name: 'Run from source' }).click();
    await expect(page).toHaveURL(BASE + '/install/#install');
    await expect(page.locator('#install-commands')).toContainText('git clone');
  });

  guideTests(() => BASE);
  blogTests(() => BASE);

  test('the voice picker stays compact with a long list', async ({ page }) => {
    await fakeSpeech(page, true, 40);
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto(BASE + '/#try');
    const picker = page.getByLabel('Browser voice');
    test.skip(
      !(await page.evaluate(
        () =>
          CSS.supports('appearance', 'base-select') && CSS.supports('selector(::picker(select))'),
      )),
      'The browser uses its native menu fallback.',
    );
    await picker.press('Space');
    const height = await picker.evaluate(
      (node) => getComputedStyle(node, '::picker(select)').maxBlockSize,
    );
    expect(height).toBe('256px');
    await expect(page.locator('#speech-voice:open')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#speech-voice:open')).toHaveCount(0);
  });

  test('online voice playback requires confirmation', async ({ page }) => {
    await fakeSpeech(page, false);
    await page.goto(BASE + '/#try');
    await expect(page.getByLabel('Browser voice').locator('option')).toHaveText([
      'Cloud Natural Voice · en-US · Online',
    ]);
    await page.getByLabel('Text to read').fill('Read this sample.');
    const speak = page.getByRole('button', { name: 'Speak' });
    page.once('dialog', (dialog) => dialog.dismiss());
    await speak.click();
    await expect(page.locator('#speech-status')).toHaveText('Online playback canceled.');
    expect(await page.evaluate(() => (window as unknown as { spoken: unknown[] }).spoken)).toEqual(
      [],
    );
    page.once('dialog', (dialog) => dialog.accept());
    await speak.click();
    expect(
      await page.evaluate(() => (window as unknown as { spoken: unknown[] }).spoken),
    ).toContainEqual({ text: 'Read this sample.', rate: 1, voice: 'Cloud Natural Voice' });
  });

  test('the reader defaults to on-device speech and enforces text limits', async ({ page }) => {
    await fakeSpeech(page);
    await page.goto(`${BASE}/#try`);
    const voice = page.getByLabel('Browser voice');
    await expect(voice).toBeEnabled();
    await expect(voice.locator('option')).toHaveText([
      'Device Voice · en-US',
      'Cloud Natural Voice · en-US · Online',
    ]);
    await expect(page.locator('input[type=file]')).toHaveCount(0);
    const text = page.getByLabel('Text to read');
    await text.fill('Hello from the website.');
    await expect(page.locator('#speech-count')).toHaveText('23 / 10,000');
    await page.getByLabel(/Speed/).fill('1.5');
    await expect(page.getByText('1.5×')).toBeVisible();
    await page.getByRole('button', { name: 'Speak' }).click();
    await expect(page.locator('#speech-status')).toHaveText('Speaking…');
    const spoken = await page.evaluate(() => (window as unknown as { spoken: unknown[] }).spoken);
    expect(spoken).toContainEqual({
      text: 'Hello from the website.',
      rate: 1.5,
      voice: 'Device Voice',
    });
    await page.getByRole('button', { name: 'Pause' }).click();
    await expect(page.locator('#speech-status')).toHaveText('Paused.');
    expect(await page.evaluate(() => window.speechSynthesis.paused)).toBe(true);
    await page.getByRole('button', { name: 'Resume' }).click();
    await expect(page.locator('#speech-status')).toHaveText('Speaking…');
    expect(await page.evaluate(() => window.speechSynthesis.paused)).toBe(false);
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(page.locator('#speech-status')).toHaveText('Stopped.');

    await text.fill('  a ');
    await page.getByRole('button', { name: 'Speak' }).click();
    await expect(page.locator('#speech-status')).toHaveText(
      'Enter at least 3 characters to speak.',
    );
    await text.fill('a sentence '.repeat(1000));
    await expect(page.locator('#speech-count')).toHaveText('10,000 / 10,000');
    await expect(text).not.toHaveAttribute('aria-invalid');
    expect(await text.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true);
    await text.evaluate((node) => {
      (node as HTMLTextAreaElement).value = 'a'.repeat(10001);
    });
    await page.getByRole('button', { name: 'Speak' }).click();
    await expect(page.locator('#speech-status')).toHaveText(
      'Shorten the passage before speaking it.',
    );
  });

  test('the demo reads sentence by sentence and highlights the one being read', async ({
    page,
  }) => {
    await fakeSpeech(page);
    await page.goto(`${BASE}/#try`);
    await expect(page.getByLabel('Browser voice')).toBeEnabled();
    await page.getByLabel('Text to read').fill('First sentence here. And a second one!');
    await page.getByRole('button', { name: 'Speak' }).click();
    const current = page.locator('#speech-readalong .current');
    await expect(current).toHaveText('First sentence here.');
    const spoken = () =>
      page.evaluate(() =>
        (window as unknown as { spoken: { text: string }[] }).spoken.map((item) => item.text),
      );
    expect(await spoken()).toEqual(['First sentence here.']);
    const finish = () =>
      page.evaluate(() => (window as unknown as { finishUtterance: () => void }).finishUtterance());
    await finish();
    await expect(current).toHaveText('And a second one!');
    expect(await spoken()).toEqual(['First sentence here.', 'And a second one!']);
    await finish();
    await expect(current).toHaveCount(0);
    await expect(page.locator('#speech-status')).toHaveText('Done.');
  });

  test('browsers without speech get an explanation', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'speechSynthesis', { value: undefined });
    });
    await page.goto(`${BASE}/#try`);
    await expect(page.locator('#speech-status')).toContainText('can’t speak text aloud');
    await expect(page.getByRole('button', { name: 'Speak' })).toBeDisabled();
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`axe finds no serious problems (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await fakeSpeech(page);
      await page.goto(`${BASE}/`);
      expect(await seriousViolations(page)).toEqual([]);
    });
  }

  test('the release history shows one version at a time, leads to the others, and passes axe', async ({
    page,
  }) => {
    await page.goto(`${BASE}/releases.html`);
    const versions = page.getByRole('navigation', { name: 'Versions' });
    expect((await versions.getByRole('link').allTextContents()).slice(0, 2)).toEqual([
      `${nameOf(LATEST)} Latest`,
      nameOf(OLDER),
    ]);
    await expect(page.getByRole('heading', { level: 2, name: nameOf(LATEST) })).toBeVisible();
    const releasedAs = LATEST.publishedAs ? ` · released as ${LATEST.publishedAs}` : '';
    await expect(page.getByText(`${formatDate(LATEST.date)}${releasedAs}`).first()).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Release page and downloads on GitHub' }),
    ).toHaveAttribute(
      'href',
      `https://github.com/carsonmcrae/ttsnative/releases/tag/v${LATEST.version}`,
    );
    await expect(page.getByText('This is the latest release')).toBeVisible();
    // No installer is published in a local build, so none is offered.
    await expect(page.getByRole('link', { name: /Download TTSNative/ })).toHaveCount(0);
    expect(await seriousViolations(page)).toEqual([]);
    await page.getByRole('link', { name: `Older: ${nameOf(OLDER)}` }).click();
    await expect(page).toHaveURL(`${BASE}/releases/${OLDER.version}/`);
    await expect(page).toHaveTitle(`${nameOf(OLDER)} · Release history · TTSNative`);
    await expect(page.getByRole('heading', { level: 2, name: nameOf(OLDER) })).toBeVisible();
    await expect(versions.getByRole('link', { name: nameOf(OLDER) })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await page.getByRole('link', { name: `Newer: ${nameOf(LATEST)}` }).click();
    await expect(page).toHaveURL(`${BASE}/releases/${LATEST.version}/`);
    await expect(page.getByRole('heading', { level: 2, name: nameOf(LATEST) })).toBeVisible();
    await page.goto(`${BASE}/releases/${OLDEST.version}/`);
    await expect(page.getByText('No older releases')).toBeVisible();
  });

  test('the home page names the latest version and links to its notes', async ({ page }) => {
    await page.goto(`${BASE}/`);
    await expect(
      page.getByRole('contentinfo').getByRole('link', { name: `Version ${LATEST.version}` }),
    ).toHaveAttribute('href', `${BASE}/releases/${LATEST.version}/`);
    // A shortened address still shows the latest release.
    await page.goto(`${BASE}/releases/`);
    await expect(page.getByRole('heading', { level: 2, name: nameOf(LATEST) })).toBeVisible();
  });

  test('the local download page links to public installers and the three install options', async ({
    page,
  }) => {
    await page.goto(`${BASE}/download/`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Download TTSNative for Windows',
    );
    await expect(page.getByRole('link', { name: 'Open the public download page' })).toHaveAttribute(
      'href',
      'https://ttsnative.com/download/',
    );
    await expect(page.getByRole('heading', { name: 'Previous Windows installers' })).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
    await page.getByRole('link', { name: 'Windows installation steps', exact: true }).click();
    await expect(page).toHaveURL(`${BASE}/install/#download`);
    await expect(page.getByRole('link', { name: 'Microsoft Store', exact: true })).toHaveAttribute(
      'href',
      'https://apps.microsoft.com/detail/9PP3BKBDJP9R',
    );
    await expect(
      page.getByRole('link', { name: 'Download the Windows installer', exact: true }),
    ).toHaveAttribute('href', 'https://ttsnative.com/download/');
    const source = page
      .getByRole('navigation', { name: 'On this page' })
      .getByRole('link', { name: 'Run from source', exact: true });
    await source.click();
    await expect(page).toHaveURL(`${BASE}/install/#install`);
    await expect(page.getByRole('region', { name: 'Install commands' })).toBeVisible();
  });

  test('the code signing policy is linked from the home page and names its approvers', async ({
    page,
  }) => {
    await page.goto(`${BASE}/`);
    await page.getByRole('contentinfo').getByRole('link', { name: 'Code signing policy' }).click();
    await expect(page).toHaveURL(`${BASE}/code-signing/`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Code signing policy');
    await expect(page.getByText('Approvers:')).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
    const sitemap = await page.request.get(`${BASE}/sitemap.xml`);
    expect(await sitemap.text()).toContain(`<loc>${BASE}/code-signing/</loc>`);
  });

  test('the 404 page links home', async ({ page }) => {
    await page.goto(`${BASE}/404.html`);
    await expect(page.getByRole('link', { name: 'Go to the TTSNative home page' })).toHaveAttribute(
      'href',
      `${BASE}/`,
    );
  });
});

test.describe('website on phones @mobile', () => {
  for (const path of ['/', '/releases.html', `/releases/${OLDEST.version}/`, '/code-signing/']) {
    test(`${path} fits the screen and passes axe`, async ({ page }) => {
      await page.goto(`${BASE}${path}`);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      expect(await seriousViolations(page)).toEqual([]);
    });
  }

  test('install commands fit and copy on phones', async ({ page }) => {
    await page.addInitScript(() => {
      let copied = '';
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text: string) => {
            copied = text;
          },
          readText: async () => copied,
        },
      });
    });
    await page.goto(`${BASE}/install/#install`);
    const commands = page.getByRole('region', { name: 'Install commands' });
    const commandText = commands.locator('code');
    await expect(commandText).toContainText('npm run dev');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      await page.evaluate(() => window.innerWidth),
    );
    const commandOverflow = await commands
      .locator('pre')
      .evaluate((pre) => pre.scrollWidth - pre.clientWidth);
    expect(commandOverflow).toBeLessThanOrEqual(0);
    await commands.getByRole('button', { name: 'Copy the install commands' }).click();
    await expect(
      commands.getByRole('button', { name: 'Copied the install commands' }),
    ).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      await commandText.textContent(),
    );
    expect(await seriousViolations(page)).toEqual([]);
  });
});
