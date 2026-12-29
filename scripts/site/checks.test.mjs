// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise crawl and indexing checks on the generated site.
 * Scope: Canonical ownership, sitemap membership, conditional content, JSON-LD and broken links.
 * Does NOT belong: Live search crawler or ranking observations.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import {
  brokenLinks,
  checkPublicAssets,
  checkReleaseFlags,
  pageProblems,
  referencedMedia,
  sitemap,
} from './checks.mjs';
import { fillPageDiscovery, robotsText } from './discovery.mjs';
import { applyConditions, dropUnreleased, releasedFlags } from './releases.mjs';

const base = 'https://test.invalid/subpath';
const page = 'guides/offline/index.html';
const canonical = base + '/guides/offline/';

/** @param {string} extra */
function document(extra = '') {
  return (
    '<head><title>Offline reading</title><meta content="A practical guide." name="description">' +
    '<link href="' +
    canonical +
    '" rel="canonical"><meta property="og:url" content="' +
    canonical +
    '">' +
    extra +
    '<!-- discovery:guide --></head><main id="main">Read offline.</main>'
  );
}

/** @param {string} source */
const rendered = (source) =>
  fillPageDiscovery(source, base, {
    page,
    title: 'Offline reading',
    description: 'A practical guide.',
    kind: 'article',
  });

test('an article stays eligible for the sitemap and represents its exact URL', () => {
  const html = rendered(document());
  const entry = { page, html, indexing: /** @type {const} */ ('index') };
  assert.deepEqual(pageProblems(entry, base), []);
  const excluded = [
    { page: 'download/index.html', html: '', indexing: /** @type {const} */ ('excluded') },
    { page: '404.html', html: '', indexing: /** @type {const} */ ('excluded') },
    { page: 'releases/index.html', html: '', indexing: /** @type {const} */ ('alias') },
  ];
  const xml = sitemap([entry, ...excluded], base);
  assert.deepEqual(
    [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]),
    [canonical],
  );
  assert.throws(() => sitemap([entry, entry], base), /Duplicate sitemap entry/);
});

test('rejects mistakes in canonical metadata, noindex and incomplete schema', () => {
  const extra = '<meta content="follow, NOINDEX" name="googlebot">';
  const html = rendered(document(extra))
    .replace(canonical, base + '/wrong/')
    .replace('"@type": "TechArticle"', '"@type":}');
  assert.deepEqual(pageProblems({ page, html, indexing: 'index' }, base), [
    page + ': incorrect or missing canonical URL',
    page + ': indexability does not match the page policy',
    page + ': invalid or missing canonical JSON-LD',
  ]);
  assert.match(
    pageProblems({ page, html: rendered(document()), indexing: 'excluded' }, base).join(),
    /indexability/,
  );
  assert.match(
    pageProblems(
      { page, html: rendered(document()) + '%WIN_URL%', indexing: 'index' },
      base,
    ).join(),
    /unresolved/,
  );
});

test('checks metadata around HTML comments and script closing whitespace', () => {
  const comment = '<!-- <meta name="robots" content="noindex"> --!>';
  const html = rendered(document(comment)).replace('</script>', '</script >');
  assert.deepEqual(pageProblems({ page, html, indexing: 'index' }, base), []);
});

test('rejects unknown release flags and keeps unreleased claims out of the production template', () => {
  const future = '<!-- if:released-2.4.0 -->new feature<!-- /if:released-2.4.0 -->';
  const current = '<!-- if:released-2.3.0 --> published feature<!-- /if:released-2.3.0 -->';
  const source = 'stable page. ' + current + future;
  checkReleaseFlags(source);
  assert.equal(
    dropUnreleased(applyConditions(source, releasedFlags(['2.3.0'], ['2.3.0']))),
    'stable page. published feature',
  );
  for (const flag of ['released-2.4', 'relased-2.4.0', 'published']) {
    assert.throws(() => checkReleaseFlags('<!-- if:' + flag + ' -->'), /Unknown website flag/);
  }
});

test('search crawler access does not opt the site into training', () => {
  const directives = robotsText(base);
  const groups = directives.trim().split('\n\n');
  for (const agent of ['*', 'Googlebot', 'Bingbot', 'OAI-SearchBot', 'PerplexityBot']) {
    assert.ok(groups[0]?.split('\n').includes('User-agent: ' + agent));
  }
  assert.match(String(groups[0]), /\nAllow: \/$/);
  assert.match(
    String(groups[1]),
    /^User-agent: GPTBot\nUser-agent: Google-Extended\nDisallow: \/$/,
  );
  assert.equal(groups[2], 'Sitemap: ' + base + '/sitemap.xml');
});

test('checks relative, absolute and cross-page fragment links on a custom Pages base', (context) => {
  const out = mkdtempSync(path.join(os.tmpdir(), 'ttsn-site-links-'));
  context.after(() => rmSync(out, { recursive: true, force: true }));
  mkdirSync(path.join(out, 'guides', 'offline'), { recursive: true });
  writeFileSync(path.join(out, 'index.html'), '<main id="download">Home</main>');
  writeFileSync(path.join(out, 'guides', 'offline', 'index.html'), '<main id="main">Guide</main>');
  const missing = '../../#install';
  const beyondBase = '/guides/offline/';
  const source =
    '<main id="main"><a href="#main">Skip</a><a href="../../#download">Download</a>' +
    '<a href="' +
    canonical +
    '#main">Guide</a><a href="https://github.com/elsewhere#outside">External</a>' +
    '<a href="' +
    missing +
    '">Missing fragment</a><a href="' +
    beyondBase +
    '">Bad base</a>' +
    '<img srcset="../../index.html 1x, ../missing.webp 2x"></main>';
  assert.deepEqual(brokenLinks(source, out, base, page), [missing, beyondBase, '../missing.webp']);
});

const installerBase = 'https://github.com/carsonmcrae/ttsnative/releases/download';
const storeUrl = 'https://apps.microsoft.com/detail/9PP3BKBDJP9R';

/** @param {string} html */
function linkDestinations(html) {
  return new Set([...html.matchAll(/<a\b[^>]*\shref="([^"]+)"/gi)].map((match) => match[1]));
}

/**
 * @param {string} out
 * @param {string[]} versions
 * @param {{ unavailable?: string, omitSignature?: boolean }} options
 */
function writeReleaseFixture(out, versions, { unavailable = '', omitSignature = false } = {}) {
  const setup = path.join(out, 'github-fixture.mjs');
  const installers = versions.map((version) => {
    const name = `TTSNative-Setup-${version}.exe`;
    const url = `${installerBase}/v${version}`;
    return {
      tag_name: `v${version}`,
      draft: false,
      prerelease: false,
      published_at: `2026-11-${version.split('.')[1]}0`,
      assets: [
        {
          name,
          size: 100_000_000,
          browser_download_url: `${url}/${name}`,
          digest: `sha256:${'a'.repeat(64)}`,
        },
        { name: 'SHA256SUMS.txt', browser_download_url: `${url}/SHA256SUMS.txt` },
        ...(omitSignature
          ? []
          : [{ name: `${name}.sig`, browser_download_url: `${url}/${name}.sig` }]),
      ],
    };
  });
  writeFileSync(
    setup,
    `globalThis.fetch = async (url, options) => {
      if (options?.method === 'HEAD') {
        const missing = ${JSON.stringify(unavailable)};
        return new Response(null, { status: missing && url.includes(missing) ? 404 : 200 });
      }
      if (!url.startsWith('https://api.github.com/')) throw new Error('Unexpected asset download');
      return Response.json(${JSON.stringify(installers)});
    };`,
  );
  return setup;
}

/** @param {string} out @param {string} setup @param {string[]} extra */
function buildWebsite(out, setup, extra = []) {
  const build = fileURLToPath(new URL('./build-site.mjs', import.meta.url));
  const output = path.join(out, 'site');
  execFileSync(process.execPath, [
    '--import',
    pathToFileURL(setup).href,
    build,
    '--out',
    output,
    '--base-url',
    base,
    ...extra,
  ]);
  return output;
}

/** @param {string} out */
function readInstallPages(out) {
  const read = (/** @type {string} */ file) => readFileSync(path.join(out, file), 'utf8');
  return {
    home: read('index.html'),
    install: read('install/index.html'),
    download: read('download/index.html'),
  };
}

/** @param {ReturnType<typeof readInstallPages>} pages @param {string | null} direct */
function assertInstallRoutes({ home, install, download }, direct) {
  for (const html of [home, install, download]) assert.ok(linkDestinations(html).has(storeUrl));
  assert.ok(linkDestinations(home).has(base + '/download/'));
  assert.ok(linkDestinations(home).has(base + '/install/#install'));
  assert.ok(linkDestinations(install).has('#install'));
  assert.ok(linkDestinations(download).has(base + '/install/#install'));
  if (direct) {
    assert.ok(linkDestinations(install).has(direct));
    assert.ok(linkDestinations(download).has(direct));
  }
}

test('the production-mode build keeps new claims gated and advertises all three installation routes', (context) => {
  const out = mkdtempSync(path.join(os.tmpdir(), 'ttsn-site-production-'));
  context.after(() => rmSync(out, { recursive: true, force: true }));
  const setup = writeReleaseFixture(out, ['2.3.0', '2.2.0', '2.1.0']);
  const output = buildWebsite(out, setup, ['--releases', 'github', '--expect-installer', '2.3.0']);
  const pages = readInstallPages(output);
  const { home, install, download } = pages;
  const features = readFileSync(path.join(output, 'features', 'index.html'), 'utf8');
  const sitemapXml = readFileSync(path.join(output, 'sitemap.xml'), 'utf8');
  const blog = readFileSync(path.join(output, 'blog', 'index.html'), 'utf8');
  const dialoguePost = readFileSync(
    path.join(output, 'blog', 'proofread-dialogue-aloud', 'index.html'),
    'utf8',
  );
  assert.ok(linkDestinations(blog).has('proofread-dialogue-aloud/'));
  for (const page of [blog, dialoguePost]) assert.match(page, /Owen tucked the flashlight/);
  assert.ok(sitemapXml.includes('<loc>' + base + '/blog/proofread-dialogue-aloud/</loc>'));
  assert.match(dialoguePost, /"@type": "BlogPosting"/);
  assert.doesNotMatch(dialoguePost, /dialogue-tags\.webp|Review dialogue shows Mira/);
  assert.doesNotMatch(blog, /tts-for-writers/);
  assert.doesNotMatch(sitemapXml, /tts-for-writers/);
  assert.throws(() => readFileSync(path.join(output, 'blog', 'tts-for-writers', 'index.html')));
  assert.throws(() =>
    readFileSync(path.join(output, 'blog', 'tts-for-writers', 'writing-desk.png')),
  );
  const guide = readFileSync(path.join(output, 'guides', 'character-voices', 'index.html'), 'utf8');
  const direct = `${installerBase}/v2.3.0/TTSNative-Setup-2.3.0.exe`;
  assertInstallRoutes(pages, direct);
  const destinations = linkDestinations(install);
  assert.ok(destinations.has('#download'));
  assert.ok(destinations.has(`${base}/download/#previous-versions`));
  assert.match(install, /git clone/);
  assert.match(download, /id="previous-versions"/);
  assert.match(download, /Windows-App#return-to-an-earlier-version/);
  assert.ok(
    linkDestinations(download).has('https://github.com/carsonmcrae/ttsnative/security/advisories'),
  );
  for (const version of ['2.3.0', '2.2.0', '2.1.0']) {
    assert.ok(download.includes(`${installerBase}/v${version}/TTSNative-Setup-${version}.exe`));
    assert.ok(download.includes(`${installerBase}/v${version}/SHA256SUMS.txt`));
    assert.ok(download.includes(`${installerBase}/v${version}/TTSNative-Setup-${version}.exe.sig`));
  }
  assert.doesNotMatch(download, /Open the public download page|TTSNative-Setup-2\.4\.0/);
  assert.ok(home.includes('"softwareVersion": "2.3.0"'));
  assert.match(home, /id="speech"/);
  const samples = [...home.matchAll(/<audio\b[^>]+>/gi)].map(([tag]) => tag);
  assert.equal(samples.length, 7);
  for (const tag of samples) {
    assert.match(tag, /\bpreload="none"/);
    assert.match(tag, /\bsrc="audio\/[^"]+\.mp3"/);
  }
  const files = readdirSync(output, { encoding: 'utf8', recursive: true });
  assert.ok(!files.includes(path.join('media', 'backup-recovery.mp4')));
  const walkthroughs = [...features.matchAll(/<video\b[^>]+>/gi)].map(([tag]) => tag);
  assert.equal(walkthroughs.length, 2);
  for (const tag of walkthroughs) assert.match(tag, /\bpreload="none"/);
  assert.match(home, /aria-current="page">Home/);
  const homeLinks = linkDestinations(home);
  for (const slug of [
    'offline-text-to-speech',
    'pdf-accessibility',
    'convert-epub-pdf-to-audiobook',
  ]) {
    const url = base + '/guides/' + slug + '/';
    assert.ok(homeLinks.has(url), 'Discoverable from the homepage: ' + url);
    assert.ok(sitemapXml.includes('<loc>' + url + '</loc>'), 'Included in the sitemap: ' + url);
  }
  assert.match(features, /"@type":"VideoObject"/);
  assert.match(features, /Choose how to use TTSNative/);
  assert.match(
    features,
    /<a class="skip" href="#main" tabindex="0">Skip to content<\/a>\s*<header/,
  );
  assert.doesNotMatch(features, /Simple TTS for a quick listen|Harbor Narrator/);
  for (const route of ['/features/', '/install/', '/about/']) {
    assert.ok(sitemapXml.includes(base + route));
  }
  assert.doesNotMatch(home, /released-2\.4\.0|TTSNative-Setup-2\.4\.0/);
  assert.doesNotMatch(guide, /Available in TTSNative 2\.4\.0 and later|released-2\.4\.0/);
  assert.match(guide, /"@type": "TechArticle"/);
  assert.match(guide, /Get TTSNative for Windows/);
});

test('the offline preview shows the Store, public installer, and source options', (context) => {
  const out = mkdtempSync(path.join(os.tmpdir(), 'ttsn-site-preview-'));
  context.after(() => rmSync(out, { recursive: true, force: true }));
  const setup = path.join(out, 'offline.mjs');
  writeFileSync(
    setup,
    'globalThis.fetch = () => { throw new Error("Preview must work offline"); };',
  );
  const output = buildWebsite(out, setup);
  const pages = readInstallPages(output);
  const { install, download } = pages;
  const dialoguePost = readFileSync(
    path.join(output, 'blog', 'proofread-dialogue-aloud', 'index.html'),
    'utf8',
  );
  assert.match(dialoguePost, /dialogue-tags\.webp/);
  assert.ok(readFileSync(path.join(output, 'tutorials', 'dialogue-tags.webp')).length > 0);
  assert.ok(linkDestinations(dialoguePost).has(base + '/#try'));
  assert.ok(linkDestinations(dialoguePost).has(base + '/guides/character-voices/'));
  assertInstallRoutes(pages, 'https://ttsnative.com/download/');
  assert.match(install, /git clone/);
  assert.doesNotMatch(install, /there's no installer|TTSNative-Setup-.*\.exe/);
  assert.match(download, /href="https:\/\/ttsnative\.com\/download\/#previous-versions"/);
  assert.doesNotMatch(
    download,
    /The latest direct installer is currently unavailable|TTSNative-Setup-.*\.exe/,
  );
});

test('an unavailable latest exe leaves Store, source and three exact earlier downloads available', (context) => {
  const out = mkdtempSync(path.join(os.tmpdir(), 'ttsn-site-installer-gap-'));
  context.after(() => rmSync(out, { recursive: true, force: true }));
  const setup = writeReleaseFixture(out, ['2.4.0', '2.3.0', '2.2.0', '2.1.0'], {
    unavailable: '/v2.4.0/',
  });
  const output = buildWebsite(out, setup, ['--releases', 'github']);
  const pages = readInstallPages(output);
  assertInstallRoutes(pages, null);
  assert.match(pages.install, /The latest direct installer is currently unavailable/);
  assert.match(pages.download, /The latest direct installer is currently unavailable/);
  assert.doesNotMatch(pages.download, /TTSNative-Setup-2\.4\.0\.exe/);
  const archive = linkDestinations(pages.download);
  assert.ok(archive.has('https://github.com/carsonmcrae/ttsnative/releases'));
  for (const version of ['2.3.0', '2.2.0', '2.1.0']) {
    assert.ok(archive.has(`${installerBase}/v${version}/TTSNative-Setup-${version}.exe`));
    assert.ok(archive.has(`https://github.com/carsonmcrae/ttsnative/releases/tag/v${version}`));
  }
  assert.throws(
    () => buildWebsite(out, setup, ['--releases', 'github', '--expect-installer', '2.4.0']),
    /expected the Windows installer 2\.4\.0 to be published; found none/,
  );
});

test('the release site gate requires reachable version-pinned verification assets', (context) => {
  const out = mkdtempSync(path.join(os.tmpdir(), 'ttsn-site-installer-verification-'));
  context.after(() => rmSync(out, { recursive: true, force: true }));
  const args = ['--releases', 'github', '--expect-installer', '2.3.0'];
  const missing = writeReleaseFixture(out, ['2.3.0'], { omitSignature: true });
  assert.throws(
    () => buildWebsite(out, missing, args),
    /expected version-pinned checksums and an updater signature for 2\.3\.0/,
  );
  const unreachable = writeReleaseFixture(out, ['2.3.0'], { unavailable: '.exe.sig' });
  assert.throws(
    () => buildWebsite(out, unreachable, args),
    /could not reach the published checksums or updater signature for 2\.3\.0/,
  );
});

test('allows normal media and rejects unreviewed asset growth or inference files', () => {
  const recording = { file: 'media/walkthrough.mp4', size: 9_172_598 };
  assert.doesNotThrow(() => checkPublicAssets([recording]));
  assert.throws(() => checkPublicAssets([{ ...recording, size: 12_000_001 }]), /larger than 12 MB/);
  assert.throws(() => checkPublicAssets(Array.from({ length: 3 }, () => recording)), /25 MB/);
  for (const file of [
    'models/model.onnx',
    'runtime/ort-wasm.wasm',
    'prototype.js',
    'local-voice-prototype.html',
    'models/model.gguf',
    'kokoro-worker.mjs',
  ]) {
    assert.throws(
      () => checkPublicAssets([{ file, size: 1 }]),
      /Unapproved model or inference asset/,
    );
  }
});

test('finds media referenced by blog pages, guides and the shared head', () => {
  const sources = [
    '<video poster="../media/blog-preview.webp" src="../media/blog-demo.mp4">',
    '<track src="%BASE_URL%/media/guide-demo.vtt">',
    '<meta property="og:image" content="%BASE_URL%/media/social-preview.png">',
  ];
  assert.deepEqual(
    [...referencedMedia(sources, 'media', 'webp|mp4|vtt|png')],
    ['blog-preview.webp', 'blog-demo.mp4', 'guide-demo.vtt', 'social-preview.png'],
  );
});
