// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Test the website's selection of published Windows installers.
 * Scope: Stable version ordering, GitHub pagination, pinned verification assets, and download gaps.
 * Does NOT belong: Rendering download pages or verifying executable bytes.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { githubReleases } from './releases.mjs';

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
  assets: [
    asset(version),
    asset(version, 'SHA256SUMS.txt', 900),
    asset(version, `TTSNative-Setup-${version}.exe.sig`, 300),
  ],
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
            status:
              typeof headStatus === 'number'
                ? headStatus
                : headStatus(url instanceof Request ? url.url : url.toString()),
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
    signature: asset('2.1.0', 'TTSNative-Setup-2.1.0.exe.sig').browser_download_url,
  });
  assert.deepEqual(installers, [installer]);
});

test('a missing latest installer is omitted and a temporary download failure stops the build', async () => {
  const old = [
    {
      ...stable('2.0.0', '2026-10-19T00:00:00Z'),
      assets: [asset('2.0.0', 'ttsnative-2.0.0-source.tar.gz')],
    },
  ];
  assert.equal((await githubReleases(fakeFetch(old))).installer, null);
  assert.equal((await githubReleases(fakeFetch([]))).installer, null);
  const broken = [stable('2.0.0', '2026-10-19T00:00:00Z')];
  assert.deepEqual(await githubReleases(fakeFetch(broken, 404)), {
    published: new Set(['2.0.0']),
    installer: null,
    installers: [],
  });
  await assert.rejects(githubReleases(fakeFetch(broken, 503)), /answers HTTP 503/);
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
    stable('2.2.0', '2026-12-12'),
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

test('a mismatched installer URL or missing digest never produces a primary download', async () => {
  const release = stable('2.1.0', '2026-11-02');
  for (const unverified of [{ digest: '' }, { browser_download_url: 'https://x/setup.exe' }]) {
    const result = await githubReleases(
      fakeFetch([
        { ...release, assets: [{ ...asset('2.1.0'), ...unverified }] },
        stable('2.0.0', '2026-10-19'),
      ]),
    );
    assert.equal(result.installer, null);
    assert.deepEqual(
      result.installers.map((item) => item.version),
      ['2.0.0'],
    );
  }
});

test('paginates release metadata and makes only HEAD requests to exact installer assets', async () => {
  const first = stable('2.3.0', '2026-11-26');
  const latest = stable('2.4.0', '2026-12-01');
  const second = stable('2.2.0', '2026-11-10');
  const third = stable('2.1.0', '2026-11-02');
  const fourth = stable('2.0.0', '2026-10-19');
  const endpoint = 'https://api.github.com/repos/carsonmcrae/ttsnative/releases?per_page=100&page=';
  /** @type {string[]} */
  const checked = [];
  const { published, installer, installers } = await githubReleases(async (input, options) => {
    const url = input instanceof Request ? input.url : input.toString();
    if (url === endpoint + '1') {
      return Response.json([latest, first], {
        headers: {
          link: '<https://api.github.com/repositories/123/releases?per_page=100&page=2>; rel="next"',
        },
      });
    }
    if (url === endpoint + '2') return Response.json([first, second, third, fourth]);
    assert.equal(options?.method, 'HEAD');
    assert.equal(options?.headers, undefined);
    checked.push(url);
    return new Response(null, { status: url === asset('2.4.0').browser_download_url ? 404 : 200 });
  });
  assert.deepEqual([...published], ['2.4.0', '2.3.0', '2.2.0', '2.1.0', '2.0.0']);
  assert.equal(installer, null);
  assert.deepEqual(
    installers.map((item) => item.version),
    ['2.3.0', '2.2.0', '2.1.0'],
  );
  assert.deepEqual(
    checked,
    ['2.4.0', '2.3.0', '2.2.0', '2.1.0'].map((version) => asset(version).browser_download_url),
  );
});

test('rejects cross-origin and repeating pagination links', async () => {
  for (const url of [
    'https://example.com/releases?page=2',
    'https://api.github.com/releases?page=1',
  ]) {
    await assert.rejects(
      githubReleases(async () => Response.json([], { headers: { link: `<${url}>; rel="next"` } })),
      /GitHub releases: invalid next page/,
    );
  }
});
