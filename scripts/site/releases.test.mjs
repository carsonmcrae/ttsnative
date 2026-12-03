// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Tests for the website's Windows download and release history.
 * Scope: Latest and earlier downloads come from stable GitHub releases; the download section is
 *   filled in, dropped or linked to the live site for preview; the history shows one version with its
 *   date, the list of versions and Older /
 *   Newer, escapes the notes and links each GitHub release; every version gets its own page; the
 *   footer names the latest release.
 * Does NOT belong: The rest of the site build (link checks in build-site.mjs).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  applyConditions,
  escapeHtml,
  fillDownload,
  fillHead,
  fillLatest,
  fillOlderInstallers,
  fillReleasePage,
  githubReleases,
  releasePages,
  releasedFlags,
  dropUnreleased,
  keepUnreleased,
  renderHistory,
} from './releases.mjs';

/** @type {import('../lib/releases.mjs').Release[]} */
const RELEASES = [
  {
    version: '2.0.0',
    date: '2026-10-19',
    publishedAs: 'Local TTS',
    revised: null,
    draft: false,
    summary: 'Fast & <private>.',
    sections: [{ key: 'new', title: 'New', items: ['Read "anything".'] }],
  },
  {
    version: '1.0.0',
    date: '2026-03-24',
    publishedAs: 'Local TTS',
    revised: null,
    draft: false,
    summary: 'The first version.',
    sections: [],
  },
];

const asset = (
  /** @type {string} */ version,
  name = `TTSNative-Setup-${version}.exe`,
  size = 300 * 1_048_576,
) => ({
  name,
  size,
  digest: 'sha256:' + 'a'.repeat(64),
  browser_download_url: `https://github.com/carsonmcrae/ttsnative/releases/download/v${version}/${name}`,
});

const stable = (/** @type {string} */ version, /** @type {string} */ published_at) => ({
  tag_name: 'v' + version,
  draft: false,
  prerelease: false,
  published_at,
  assets: [asset(version), asset(version, 'SHA256SUMS.txt', 900)],
});

/**
 * @param {unknown[]} releases
 * @param {number | ((url: string) => number)} headStatus
 * @returns {typeof fetch}
 */
function fakeFetch(releases, headStatus = 200) {
  return /** @type {typeof fetch} */ (
    async (url, init) =>
      init?.method === 'HEAD'
        ? new Response(null, {
            status: typeof headStatus === 'number' ? headStatus : headStatus(String(url)),
          })
        : new Response(JSON.stringify(releases), { status: 200 })
  );
}

test('the latest stable release with an installer is advertised', async () => {
  const { published, installer, installers } = await githubReleases(
    fakeFetch([
      { ...stable('2.2.0', '2026-12-01T00:00:00Z'), draft: true },
      {
        ...stable('2.2.0', '2026-11-20T00:00:00Z'),
        tag_name: 'v2.2.0-rc.1',
        prerelease: true,
      },
      { ...stable('2.2.0', '2026-11-21T00:00:00Z'), tag_name: 'v2.2.0-books.1' },
      stable('2.1.0', '2026-11-02T10:00:00Z'),
      { ...stable('2.0.0', '2026-10-19T20:29:48Z'), assets: [] },
    ]),
  );
  assert.deepEqual(
    [...published].toSorted((a, b) => a.localeCompare(b)),
    ['2.0.0', '2.1.0'],
  );
  assert.deepEqual(installer, {
    version: '2.1.0',
    url: asset('2.1.0').browser_download_url,
    size: 300 * 1_048_576,
    date: '2026-11-02',
    checksums: asset('2.1.0', 'SHA256SUMS.txt').browser_download_url,
  });
  assert.deepEqual(installers, [installer]);
});

test('no installer is advertised before one is published, and a broken link fails the build', async () => {
  const old = [
    {
      ...stable('2.0.0', '2026-10-19T00:00:00Z'),
      assets: [asset('2.0.0', 'ttsnative-2.0.0-source.tar.gz')],
    },
  ];
  assert.equal((await githubReleases(fakeFetch(old))).installer, null);
  assert.equal((await githubReleases(fakeFetch([]))).installer, null);
  const broken = [stable('2.0.0', '2026-10-19T00:00:00Z')];
  await assert.rejects(githubReleases(fakeFetch(broken, 404)), /answers HTTP 404/);
  await assert.rejects(
    githubReleases(/** @type {typeof fetch} */ (async () => new Response('', { status: 403 }))),
    /HTTP 403/,
  );
});

test('retains three reachable versioned installers and skips withdrawn or unverified builds', async () => {
  const releases = [
    stable('2.0.0', '2026-10-19'),
    stable('2.6.0', '2026-12-08'),
    stable('2.5.0', '2026-12-03'),
    stable('2.4.0', '2026-12-01'),
    {
      ...stable('2.3.1', '2026-11-27'),
      assets: [{ ...asset('2.3.1'), digest: '' }],
    },
    { ...stable('2.3.0', '2026-11-26'), assets: [asset('2.3.1')] },
    stable('2.2.0', '2026-11-10'),
    stable('2.1.0', '2026-11-02'),
  ];
  /** @type {string[]} */
  const checked = [];
  const { installer, installers } = await githubReleases(
    fakeFetch(releases, (url) => {
      checked.push(url);
      if (url.includes('/v2.5.0/')) return 410;
      if (url.includes('/v2.4.0/')) return 404;
      return 200;
    }),
  );
  assert.equal(installer?.version, '2.6.0');
  assert.deepEqual(
    installers.map((item) => item.version),
    ['2.6.0', '2.2.0', '2.1.0'],
  );
  assert.deepEqual(
    checked,
    ['2.6.0', '2.5.0', '2.4.0', '2.2.0', '2.1.0'].map(
      (version) => asset(version).browser_download_url,
    ),
  );
  await assert.rejects(
    githubReleases(fakeFetch(releases, (url) => (url.includes('/v2.5.0/') ? 503 : 200))),
    /TTSNative-Setup-2\.5\.0\.exe.*HTTP 503/,
  );
});

test('a source-only release preserves earlier installers without making one the primary', async () => {
  const { installer, installers } = await githubReleases(
    fakeFetch([{ ...stable('2.2.0', '2026-11-10'), assets: [] }, stable('2.1.0', '2026-11-02')]),
  );
  assert.equal(installer, null);
  assert.deepEqual(
    installers.map((item) => item.version),
    ['2.1.0'],
  );
});

test('a latest installer with a mismatched URL or missing digest fails the public build', async () => {
  const release = stable('2.1.0', '2026-11-02');
  for (const unverified of [{ digest: '' }, { browser_download_url: 'https://x/setup.exe' }]) {
    await assert.rejects(
      githubReleases(fakeFetch([{ ...release, assets: [{ ...asset('2.1.0'), ...unverified }] }])),
      /has no verified GitHub release digest or download URL/,
    );
  }
});

test('earlier installer links display the date, size and verification material for each version', () => {
  const template =
    '<!-- if:older-installers --><ul>%OLDER_INSTALLERS%</ul><!-- /if:older-installers -->';
  const installer = {
    version: '2.1.0',
    url: 'https://x/setup.exe?size=0&download=1',
    size: 310 * 1_048_576,
    date: '2026-11-02',
    checksums: 'https://x/SHA256SUMS.txt',
  };
  const earlier = { ...installer, version: '2.0.0', checksums: null };
  const html = fillOlderInstallers(template, [installer, earlier]);
  assert.match(
    html,
    /size=0&amp;download=1">TTSNative-Setup-2\.1\.0\.exe<\/a> · 310 MB · November 2, 2026/,
  );
  assert.match(html, /releases\/tag\/v2\.1\.0">2\.1\.0 release notes/);
  assert.match(html, /releases\/tag\/v2\.0\.0">2\.0\.0 release notes/);
  assert.match(html, /SHA256SUMS\.txt">2\.1\.0 SHA-256 checksums/);
  assert.doesNotMatch(html, /2\.0\.0 SHA-256 checksums/);
  assert.equal(fillOlderInstallers(template, []), '');
});

test('the local download preview points to the live site without claiming a release version', () => {
  const page = [
    '<!-- if:windows-options --><a href="%WIN_URL%">Windows</a><!-- /if:windows-options -->',
    '<!-- if:preview-download -->Preview<!-- /if:preview-download -->',
    '<!-- if:no-preview-download -->Public<!-- /if:no-preview-download -->',
    '<!-- if:download -->%WIN_VERSION%<!-- /if:download -->',
  ].join('\n');
  assert.match(
    fillDownload(page, null, true),
    /href="https:\/\/ttsnative\.com\/download\/">Windows<\/a>\s*Preview/,
  );
  assert.doesNotMatch(fillDownload(page, null, true), /%WIN_|Public/);
  assert.equal(fillDownload(page, null).trim(), 'Public');
});

test('the permanent Windows download page lets the visitor choose when to download', () => {
  const page = readFileSync(new URL('../../site/download/index.html', import.meta.url), 'utf8');
  const installer = {
    version: '2.1.0',
    url: 'https://x/a.exe',
    size: 310 * 1_048_576,
    date: '2026-11-02',
    checksums: 'https://x/SHA256SUMS.txt',
  };
  const published = fillDownload(page, installer);
  assert.doesNotMatch(published, /http-equiv="refresh"/i);
  assert.match(
    published,
    /<a class="btn primary" href="https:\/\/x\/a\.exe">Download TTSNative-Setup-2\.1\.0\.exe<\/a>/,
  );
  assert.match(published, /TTSNative 2\.1\.0 for Windows \(310 MB\)/);
  const unpublished = fillDownload(page, null);
  assert.match(unpublished, /Run TTSNative from its source code/);
  assert.doesNotMatch(unpublished, /\.exe|%WIN_/);
});

test('the download section is filled in, or replaced by the source install', () => {
  const page =
    '<!-- if:download --><a href="%WIN_URL%">%WIN_VERSION% · %WIN_SIZE% · %WIN_DATE% · %WIN_SUMS%</a><!-- /if:download -->\n<!-- if:no-download --><a href="#install">Install</a><!-- /if:no-download -->\n';
  assert.equal(fillDownload(page, null), '<a href="#install">Install</a>');
  assert.equal(
    fillDownload(page, {
      version: '2.1.0',
      url: 'https://x/a.exe',
      size: 310 * 1_048_576,
      date: '2026-11-02',
      checksums: null,
    }),
    '<a href="https://x/a.exe">2.1.0 · 310 MB · November 2, 2026 · https://github.com/carsonmcrae/ttsnative/releases/latest</a>',
  );
  assert.equal(
    applyConditions('<!-- if:a -->A<!-- /if:a --><!-- if:b -->B<!-- /if:b -->', {
      a: true,
      b: false,
    }),
    'A',
  );
  // A block another pass decides is left alone.
  assert.equal(applyConditions('<!-- if:c -->C<!-- /if:c -->', {}), '<!-- if:c -->C<!-- /if:c -->');
  // A feature card waits for its version to be published; local builds show every known version.
  const cards =
    '<!-- if:released-2.0.0 -->old<!-- /if:released-2.0.0 --><!-- if:released-2.1.0 -->new<!-- /if:released-2.1.0 -->';
  assert.equal(applyConditions(cards, releasedFlags(['2.0.0', '2.1.0'], ['2.0.0'])), 'old');
  assert.equal(
    applyConditions(cards, releasedFlags(['2.0.0', '2.1.0'], ['2.0.0', '2.1.0'])),
    'oldnew',
  );
  assert.deepEqual(releasedFlags(['2.1.0'], []), { 'released-2.1.0': false });
  // A version without notes yet has no flag; its block must still be dropped, and only such blocks.
  const undecided =
    '<!-- if:released-2.2.0 -->later<!-- /if:released-2.2.0 --><!-- if:release -->x<!-- /if:release -->';
  assert.equal(
    dropUnreleased(applyConditions(undecided, releasedFlags(['2.0.0'], ['2.0.0']))),
    '<!-- if:release -->x<!-- /if:release -->',
  );
  assert.equal(dropUnreleased(applyConditions(cards, releasedFlags(['2.0.0'], ['2.0.0']))), 'old');
  assert.equal(
    keepUnreleased(applyConditions(cards, releasedFlags(['2.0.0'], ['2.0.0']))),
    'oldnew',
  );
});

test('the features page shows published music details and the optional 2.2.0 reading features', () => {
  const homepage = readFileSync(new URL('../../site/features/index.html', import.meta.url), 'utf8');
  const known = ['2.1.0', '2.2.0'];
  const published = dropUnreleased(applyConditions(homepage, releasedFlags(known, known)));
  assert.match(published, /<h3>Background music<\/h3>/);
  assert.match(published, /New piano pieces and nature recordings run about five to eight minutes/);
  assert.match(published, /<h3>Sound effects and Immersive reading<\/h3>/);
  assert.match(published, /Effects and music stay off until you turn them on\./);
  assert.doesNotMatch(published, /<!-- \/?if:released-/);

  const earlier = dropUnreleased(applyConditions(homepage, releasedFlags(known, ['2.1.0'])));
  assert.match(earlier, /<h3>Background music<\/h3>/);
  assert.doesNotMatch(earlier, /New piano pieces and nature recordings/);
  assert.doesNotMatch(earlier, /Sound effects and Immersive reading/);
  const unpublished = dropUnreleased(applyConditions(homepage, releasedFlags(known, [])));
  assert.doesNotMatch(unpublished, /<h3>Background music<\/h3>/);
  assert.doesNotMatch(unpublished, /Sound effects and Immersive reading/);
});

test('2.4 features appear on public pages only after their release is published', () => {
  const homepage = ['features', 'install']
    .map((page) =>
      readFileSync(new URL('../../site/' + page + '/index.html', import.meta.url), 'utf8'),
    )
    .join('\n');
  const earlier = ['2.1.0', '2.2.0', '2.3.0'];
  const known = [...earlier, '2.4.0'];
  const pending = dropUnreleased(applyConditions(homepage, releasedFlags(known, earlier)));
  const published = dropUnreleased(applyConditions(homepage, releasedFlags(known, known)));
  for (const feature of [
    'Add several files at once',
    'underlines the current word',
    'Repeat each sentence up to five times',
    'enable the book catalog in Settings',
    'Queue up to ten MP3 or M4B audiobook exports',
    'Find books, settings, and help',
    'Read scanned PDFs',
    'Review character voices',
    'directly from Windows File Explorer',
  ]) {
    assert.ok(!pending.includes(feature), feature);
    assert.ok(published.includes(feature), feature);
  }
});

test('Writing Desk and the Russian voice only appear after their release', () => {
  const features = readFileSync(new URL('../../site/features/index.html', import.meta.url), 'utf8');
  const current = ['2.4.0'];
  const next = [...current, '2.5.0'];
  const pending = dropUnreleased(applyConditions(features, releasedFlags(next, current)));
  const published = dropUnreleased(applyConditions(features, releasedFlags(next, next)));
  assert.doesNotMatch(
    pending,
    /Write and listen to your manuscript|Ollama or llama\.cpp|Piper Russian pack/,
  );
  assert.match(published, /Write and listen to your manuscript/);
  assert.match(published, /Ollama or llama\.cpp/);
  assert.match(published, /Piper Russian pack/);
});

test('nested flags are decided inside unknown wrappers without leaking hidden content', () => {
  const page =
    'before  <!-- if:download -->A<!-- if:released-2.2.0 -->B<!-- /if:released-2.2.0 -->C<!-- /if:download -->\nafter';
  const decided = applyConditions(page, { 'released-2.2.0': true });
  assert.equal(decided, 'before  <!-- if:download -->ABC<!-- /if:download -->\nafter');
  assert.equal(applyConditions(decided, { download: true }), 'beforeABCafter');
  assert.equal(applyConditions(decided, { download: false }), 'beforeafter');

  const unreleased =
    '<!-- if:download -->A<!-- if:released-9.0.0 -->hidden<!-- if:release -->nested<!-- /if:release -->secret<!-- /if:released-9.0.0 -->B<!-- /if:download -->';
  assert.equal(dropUnreleased(unreleased), '<!-- if:download -->AB<!-- /if:download -->');
  assert.equal(
    keepUnreleased(unreleased),
    '<!-- if:download -->Ahidden<!-- if:release -->nested<!-- /if:release -->secretB<!-- /if:download -->',
  );
});

test('same-name conditions nest correctly without a fixed number of evaluation passes', () => {
  const repeated = '<!-- if:ready -->'.repeat(200) + 'ready' + '<!-- /if:ready -->'.repeat(200);
  assert.equal(applyConditions(repeated, { ready: true }), 'ready');
  assert.equal(applyConditions(repeated, { ready: false }), '');
  assert.equal(applyConditions(repeated, {}), repeated);
  const future = repeated.replaceAll('if:ready', 'if:released-9.0.0');
  assert.equal(dropUnreleased(future), '');
  assert.equal(keepUnreleased(future), 'ready');
});

test('only complete conditional markers are evaluated and malformed pairs fail closed', () => {
  const ordinary =
    'if:released-2.2.0 <!-- release-history --> <!-- if:released-next -->later<!-- /if:released-next -->';
  assert.equal(dropUnreleased(ordinary), ordinary);
  assert.equal(keepUnreleased(ordinary), ordinary);
  const spaces = ' '.repeat(20_000);
  const spaced = 'abc' + spaces + 'def' + spaces + '<!-- if:ready -->x<!-- /if:ready -->';
  assert.equal(applyConditions(spaced, {}), spaced);
  assert.equal(applyConditions(spaced, { ready: true }), 'abc' + spaces + 'defx');
  const inherited = '<!-- if:constructor -->unknown<!-- /if:constructor -->';
  assert.equal(applyConditions(inherited, {}), inherited);
  assert.throws(() => applyConditions('<!-- /if:ready -->', {}), /unmatched closing/);
  assert.throws(
    () => dropUnreleased('<!-- if:released-9.0.0 -->secret<!-- /if:released-8.0.0 -->'),
    /unmatched closing/,
  );
  assert.throws(
    () => keepUnreleased('<!-- if:released-9.0.0 -->secret'),
    /never closed: if:released-9.0.0/,
  );
});

test('the history shows one version with its date, every version listed, and the way around', () => {
  const html = renderHistory(RELEASES);
  assert.match(html, /<h2 id="release-title">Local TTS 2\.0\.0<\/h2>/);
  assert.match(
    html,
    /<time datetime="2026-10-19">October 19, 2026<\/time> · released as Local TTS/,
  );
  assert.match(html, /Fast &amp; &lt;private&gt;\./);
  assert.match(html, /<li>Read &quot;anything&quot;\.<\/li>/);
  assert.match(html, /releases\/tag\/v2\.0\.0/);
  assert.match(
    html,
    /<a href="%BASE_URL%\/releases\/2\.0\.0\/" aria-current="page">Local TTS 2\.0\.0 <small>Latest<\/small><\/a>/,
  );
  assert.match(html, /<a href="%BASE_URL%\/releases\/1\.0\.0\/">Local TTS 1\.0\.0<\/a>/);
  assert.match(html, /rel="prev">.*Older: Local TTS 1\.0\.0<\/a>/);
  assert.match(html, /This is the latest release/);
  const oldest = renderHistory(RELEASES, 1);
  assert.match(oldest, /<h2 id="release-title">Local TTS 1\.0\.0<\/h2>/);
  assert.match(oldest, /No older releases/);
  assert.match(oldest, /rel="next">Newer: Local TTS 2\.0\.0 /);
  assert.doesNotMatch(oldest, /<h3>/);
  assert.match(renderHistory([]), /No release has been published yet/);
  assert.equal(escapeHtml('a<b>&"'), 'a&lt;b&gt;&amp;&quot;');
});

test('every version gets its own page, and the index shows the latest', () => {
  const pages = releasePages(RELEASES);
  assert.deepEqual(
    pages.map((page) => [page.file, page.selected]),
    [
      ['releases.html', 0],
      ['releases/index.html', 0],
      ['releases/2.0.0/index.html', 0],
      ['releases/1.0.0/index.html', 1],
    ],
  );
  assert.equal(pages[1]?.canonical, '%BASE_URL%/releases.html');
  const oldest = pages[3];
  assert.ok(oldest);
  assert.equal(oldest.title, 'Local TTS 1.0.0 · Release history · TTSNative');
  assert.equal(oldest.description, 'What changed in Local TTS 1.0.0, released March 24, 2026.');
  assert.equal(oldest.canonical, '%BASE_URL%/releases/1.0.0/');
  const template =
    '<title>%PAGE_TITLE%</title><meta content="%PAGE_DESCRIPTION%"><link href="%PAGE_URL%"><!-- release-history -->';
  const html = fillReleasePage(template, RELEASES, oldest);
  assert.match(html, /^<title>Local TTS 1\.0\.0 · Release history · TTSNative<\/title>/);
  assert.match(html, /<link href="%BASE_URL%\/releases\/1\.0\.0\/">/);
  assert.match(html, /<h2 id="release-title">Local TTS 1\.0\.0<\/h2>/);
  const first = pages[0];
  assert.ok(first);
  assert.match(fillReleasePage(template, [], first), /No release has been published yet/);
});

test('the footer names the latest release, or nothing before the first one', () => {
  const page =
    'a<!-- if:release --> <a href="%LATEST_PATH%">%LATEST_NAME% (%LATEST_VERSION%, %LATEST_DATE%)</a><!-- /if:release -->b';
  assert.equal(fillLatest(page, null), 'ab');
  assert.equal(
    fillLatest(page, RELEASES[0] ?? null),
    'a <a href="%BASE_URL%/releases/2.0.0/">Local TTS 2.0.0 (2.0.0, October 19, 2026)</a>b',
  );
});

test('the shared head goes where a page asks, relative to the page folder', () => {
  const shared = `<!--\n  Purpose: shared.\n-->\n<meta name="a" content="%BASE_URL%/x.png" />\n<link rel="stylesheet" href="%ROOT%styles.css" />\n`;
  const page = '  <head>\n    <title>t</title>\n    <!-- head:shared -->\n  </head>';
  assert.equal(
    fillHead(page, shared, 'index.html'),
    '  <head>\n    <title>t</title>\n    <meta name="a" content="%BASE_URL%/x.png" />\n    <link rel="stylesheet" href="styles.css" />\n  </head>',
  );
  assert.match(fillHead(page, shared, 'download/index.html'), /href="\.\.\/styles\.css"/);
  assert.match(
    fillHead(page, shared, 'releases/2.0.0/index.html'),
    /href="\.\.\/\.\.\/styles\.css"/,
  );
  assert.equal(fillHead('<head></head>', shared, 'index.html'), '<head></head>');
  assert.equal(
    fillHead('<!-- head:shared -->', '<meta name="b" />\n', 'index.html'),
    '<meta name="b" />',
  );
  assert.throws(
    () => fillHead('<!-- head:shared -->', '<!--\n  Purpose: shared.\n<meta />', 'index.html'),
    /never closed/,
  );
});
