// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: End-to-end tests for the TTSNative website (site/), built the way GitHub Pages builds it.
 * Scope: Builds the site with scripts/site/build-site.mjs and serves it over loopback; checks the
 *   calls to action reach real sections, the base URL fills canonical and social links, the browser
 *   speech demo (a scripted SpeechSynthesis: on-device voices only, local text file opening,
 *   sequential playback, pause, stop and unsupported browsers), axe in light and dark, phones
 *   get no sideways scrolling on the home, install, release and code signing pages, the release
 *   history has a page per version with Older and Newer links and the latest version named in the
 *   footer, and the blog and code signing policy are linked and listed in the sitemap.
 * Does NOT belong: The app (the other specs) or the page's wording.
 */
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, statSync } from 'node:fs';
import type { Server } from 'node:http';
import { createServer } from 'node:http';
import path from 'node:path';
import { formatDate, readReleases } from '../../scripts/lib/releases.mjs';
import { seriousViolations } from './helpers';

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

const OUT = path.join(process.cwd(), '.tools', 'site-e2e');
const PORT = 8792;
const BASE = `http://127.0.0.1:${PORT}`;
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml',
  '.txt': 'text/plain',
};

let server: Server;

test.beforeAll(async () => {
  execFileSync(process.execPath, ['scripts/site/build-site.mjs', '--out', OUT, '--base-url', BASE]);
  server = createServer((req, res) => {
    let file = decodeURIComponent(new URL(req.url ?? '/', BASE).pathname);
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
  await new Promise<void>((resolve) => server.listen(PORT, '127.0.0.1', resolve));
});

test.afterAll(() => {
  server.close();
});

/**
 * A scripted SpeechSynthesis: one voice on the device, one online; records what it was asked and
 * queues utterances like a browser (window.finishUtterance() ends the one being spoken).
 */
async function fakeSpeech(page: Page, hasDeviceVoice = true) {
  await page.addInitScript((includeDeviceVoice) => {
    const spoken: { text: string; rate: number; voice: string }[] = [];
    const voices = [
      {
        name: 'Cloud Voice',
        lang: 'en-US',
        localService: false,
        voiceURI: 'cloud',
        default: false,
      },
      {
        name: 'Device Voice',
        lang: 'en-US',
        localService: true,
        voiceURI: 'device',
        default: true,
      },
    ];
    class Utterance {
      text: string;
      rate = 1;
      lang = '';
      voice: { name: string } | null = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((event: { error: string }) => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    const queue: Utterance[] = [];
    let paused = false;
    // The real speechSynthesis is a read-only accessor, so it is redefined rather than assigned.
    Object.defineProperties(window, {
      SpeechSynthesisUtterance: { value: Utterance, configurable: true },
      spoken: { value: spoken },
      finishUtterance: {
        value: () => {
          if (paused) return;
          const finished = queue.shift();
          const queued = queue[0];
          finished?.onend?.();
          queued?.onstart?.();
        },
      },
      speechSynthesis: {
        configurable: true,
        value: {
          getVoices: () => (includeDeviceVoice ? voices : voices.slice(0, 1)),
          addEventListener: () => undefined,
          get paused() {
            return paused;
          },
          pause: () => {
            paused = true;
          },
          resume: () => {
            paused = false;
          },
          cancel: () => {
            spoken.push({ text: '(cancel)', rate: 0, voice: '' });
            for (const u of queue.splice(0)) u.onerror?.({ error: 'interrupted' });
          },
          speak: (u: Utterance) => {
            spoken.push({ text: u.text, rate: u.rate, voice: u.voice?.name ?? '' });
            queue.push(u);
            if (queue.length === 1) u.onstart?.();
          },
        },
      },
    });
  }, hasDeviceVoice);
}

test.describe('website @site @cross-browser', () => {
  test('calls to action reach their pages, and social links use the base URL', async ({ page }) => {
    await page.goto(`${BASE}/`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Free text-to-speech');
    await expect(page.getByRole('region', { name: 'Browser reader' })).toBeVisible();
    for (const [name, destination, heading] of [
      ['Get TTSNative', '/install/', 'Install TTSNative'],
      ['Explore the app', '/features/', 'TTSNative features'],
    ] as const) {
      const link = page.getByRole('main').getByRole('link', { name, exact: true });
      await expect(link).toHaveAttribute('href', BASE + destination);
      await link.click();
      await expect(page).toHaveURL(BASE + destination);
      await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
      await page.goBack();
    }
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
    expect(html).toContain('Free text-to-speech</h1>');
    expect(html).toMatch(/<meta name="description" content="[^"]*browser[^"]*offline on Windows/i);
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
    expect(html).not.toContain('%APP_SUMMARY%');
  });

  test('public guides are linked, crawlable and fit a narrow screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto(BASE + '/');
    await page.getByRole('banner').getByRole('link', { name: 'Guides', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Guides for local text-to-speech',
    );
    const guide = BASE + '/guides/character-voices/';
    await page.locator('main a[href="' + guide + '"]').click();
    await expect(page).toHaveURL(guide);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', guide);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/character|dialogue/i);
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
    const response = await page.request.get(guide);
    const html = await response.text();
    expect(response.ok()).toBeTruthy();
    expect(html).toContain('"@type": "TechArticle"');
    expect(html).toContain('How to get started');
    expect(html).toContain('Source and documentation on GitHub');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await page.getByRole('link', { name: 'All guides' }).click();
    await expect(page).toHaveURL(BASE + '/guides/');
  });

  test('the blog leads to a crawlable article and back to the browser reader', async ({ page }) => {
    const article = `${BASE}/blog/listen-to-documents-offline/`;
    await page.goto(`${BASE}/`);
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Blog' })
      .click();
    await expect(page.getByRole('heading', { name: 'Blog', level: 1 })).toBeVisible();
    await page
      .getByRole('link', { name: 'Why I built TTSNative to read documents aloud', exact: true })
      .click();
    await expect(page).toHaveURL(article);
    await expect(
      page.getByRole('heading', {
        name: 'Why I built TTSNative to read documents aloud',
        level: 1,
      }),
    ).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', article);
    const markup = await page.locator('script[type="application/ld+json"]').textContent();
    expect(markup).toContain('"@type": "BlogPosting"');
    const sitemap = await page.request.get(`${BASE}/sitemap.xml`);
    const urls = await sitemap.text();
    expect(urls).toContain(`<loc>${BASE}/blog/</loc>`);
    expect(urls).toContain(`<loc>${article}</loc>`);
    await page.getByRole('link', { name: 'Open the browser reader' }).click();
    await expect(page).toHaveURL(`${BASE}/#try`);
    await expect(page.getByRole('region', { name: 'Browser reader' })).toBeVisible();
  });

  test('the speech demo opens a local file and speaks only with on-device voices', async ({
    page,
  }) => {
    await fakeSpeech(page);
    await page.goto(`${BASE}/#try`);
    const voice = page.getByLabel('Browser voice');
    await expect(voice).toBeEnabled();
    await expect(voice.locator('option')).toHaveText(['Device Voice · en-US']);

    await page.getByLabel('Open a text file').setInputFiles({
      name: 'reading.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Hello from the website.'),
    });
    await expect(page.getByLabel('Text to read')).toHaveValue('Hello from the website.');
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

    await page.getByLabel('Text to read').fill('  ');
    await page.getByRole('button', { name: 'Speak' }).click();
    await expect(page.locator('#speech-status')).toHaveText('Type something to read first.');
  });

  test('the browser reader stays disabled if it can find only online voices', async ({ page }) => {
    await fakeSpeech(page, false);
    await page.goto(`${BASE}/#try`);
    await expect(page.getByLabel('Browser voice')).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Speak' })).toBeDisabled();
    await expect(page.locator('#speech-status')).toContainText('No on-device voice is available.');
    await expect(page.getByLabel('Browser voice').locator('option')).toHaveText([
      'No voices found',
    ]);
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

  test('the permanent download address says plainly when no installer is published', async ({
    page,
  }) => {
    await page.goto(`${BASE}/download/`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Download TTSNative for Windows',
    );
    await expect(page.getByText("The Windows installer hasn't been published yet.")).toBeVisible();
    const source = page.getByRole('link', { name: 'Run TTSNative from its source code' });
    await expect(source).toHaveAttribute('href', `${BASE}/install/#install`);
    expect(await seriousViolations(page)).toEqual([]);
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
