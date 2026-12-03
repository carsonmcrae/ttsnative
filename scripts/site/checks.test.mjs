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

test('the production-mode build keeps new claims gated and advertises the two verified routes', (context) => {
  const out = mkdtempSync(path.join(os.tmpdir(), 'ttsn-site-production-'));
  context.after(() => rmSync(out, { recursive: true, force: true }));
  const setup = path.join(out, 'github-fixture.mjs');
  const build = fileURLToPath(new URL('./build-site.mjs', import.meta.url));
  const output = path.join(out, 'site');
  const installerBase = 'https://github.com/carsonmcrae/ttsnative/releases/download';
  const installers = ['2.3.0', '2.2.0', '2.1.0'].map((version) => {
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
      ],
    };
  });
  writeFileSync(
    setup,
    'globalThis.fetch = async (url, options) => options?.method === "HEAD" ? ' +
      'new Response(null, {status: 200}) : Response.json(' +
      JSON.stringify([
        {
          tag_name: 'v2.4.0',
          draft: true,
          prerelease: false,
          published_at: '2026-11-30',
          assets: [],
        },
        ...installers,
      ]) +
      ');',
  );
  execFileSync(process.execPath, [
    '--import',
    pathToFileURL(setup).href,
    build,
    '--out',
    output,
    '--base-url',
    base,
    '--releases',
    'github',
    '--expect-installer',
    '2.3.0',
  ]);
  const home = readFileSync(path.join(output, 'index.html'), 'utf8');
  const install = readFileSync(path.join(output, 'install', 'index.html'), 'utf8');
  const download = readFileSync(path.join(output, 'download', 'index.html'), 'utf8');
  const features = readFileSync(path.join(output, 'features', 'index.html'), 'utf8');
  const sitemapXml = readFileSync(path.join(output, 'sitemap.xml'), 'utf8');
  const blog = readFileSync(path.join(output, 'blog', 'index.html'), 'utf8');
  assert.doesNotMatch(blog, /tts-for-writers/);
  assert.doesNotMatch(sitemapXml, /tts-for-writers/);
  assert.throws(() => readFileSync(path.join(output, 'blog', 'tts-for-writers', 'index.html')));
  assert.throws(() =>
    readFileSync(path.join(output, 'blog', 'tts-for-writers', 'writing-desk.png')),
  );
  const guide = readFileSync(path.join(output, 'guides', 'character-voices', 'index.html'), 'utf8');
  const destinations = new Set(
    [...install.matchAll(/<a\b[^>]*\shref="([^"]+)"/gi)].map((match) => match[1]),
  );
  assert.ok(destinations.has(`${installerBase}/v2.3.0/TTSNative-Setup-2.3.0.exe`));
  assert.ok(destinations.has('https://apps.microsoft.com/detail/9PP3BKBDJP9R'));
  assert.ok(destinations.has('#download'));
  assert.ok(destinations.has(`${base}/download/#previous-versions`));
  assert.match(install, /git clone/);
  assert.match(download, /id="previous-versions"/);
  assert.match(download, /Windows-App#return-to-an-earlier-version/);
  for (const version of ['2.3.0', '2.2.0', '2.1.0']) {
    assert.ok(download.includes(`${installerBase}/v${version}/TTSNative-Setup-${version}.exe`));
    assert.ok(download.includes(`${installerBase}/v${version}/SHA256SUMS.txt`));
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
  const homeLinks = new Set(
    [...home.matchAll(/<a\b[^>]*\shref="([^"]+)"/gi)].map((match) => match[1]),
  );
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
  assert.match(features, /<a class="skip" href="#main">Skip to content<\/a>\s*<header/);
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
  const build = fileURLToPath(new URL('./build-site.mjs', import.meta.url));
  const setup = path.join(out, 'offline.mjs');
  const output = path.join(out, 'site');
  writeFileSync(
    setup,
    'globalThis.fetch = () => { throw new Error("Preview must work offline"); };',
  );
  execFileSync(process.execPath, [
    '--import',
    pathToFileURL(setup).href,
    build,
    '--out',
    output,
    '--base-url',
    base,
  ]);
  const install = readFileSync(path.join(output, 'install', 'index.html'), 'utf8');
  const download = readFileSync(path.join(output, 'download', 'index.html'), 'utf8');
  assert.match(install, /href="https:\/\/apps\.microsoft\.com\/detail\/9PP3BKBDJP9R"/);
  assert.match(
    install,
    /href="https:\/\/ttsnative\.com\/download\/">Download the installer instead/,
  );
  assert.match(install, /href="#install">Run from source/);
  assert.match(install, /git clone/);
  assert.doesNotMatch(install, /there's no installer|TTSNative-Setup-.*\.exe/);
  assert.match(download, /href="https:\/\/ttsnative\.com\/download\/#previous-versions"/);
  assert.doesNotMatch(
    download,
    /The latest release has no Windows installer|TTSNative-Setup-.*\.exe/,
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
