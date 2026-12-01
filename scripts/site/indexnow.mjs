// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Prepare search update notifications for genuinely changed public pages.
 * Scope: Compare two generated sitemap snapshots and optionally notify IndexNow after publication.
 * Does NOT belong: Website deployment, ownership setup, analytics or discovery of private content.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const origin = 'https://ttsnative.com';
const endpoint = 'https://api.indexnow.org/indexnow';

/** @param {string} directory */
function snapshot(directory) {
  const root = path.resolve(directory);
  const sitemap = readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)];
  if (locs.length === 0) throw new Error('The snapshot has no canonical URLs.');
  return new Map(
    locs.map(([, value]) => {
      const url = new URL(String(value));
      if (url.origin !== origin || url.search || url.hash || url.username || url.password) {
        throw new Error('Snapshot URLs must be canonical pages on ttsnative.com.');
      }
      // The site generator uses slugs and fixed filenames. Refuse encoded separators and traversal.
      if (!/^\/(?:[a-zA-Z0-9._-]+\/)*[a-zA-Z0-9._-]*$/.test(url.pathname)) {
        throw new Error('Unexpected snapshot URL path.');
      }
      const page = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
      return [url.href, readFileSync(path.join(root, page.slice(1)), 'utf8')];
    }),
  );
}

/**
 * @param {Map<string, string>} before
 * @param {Map<string, string>} after
 */
export function changedPages(before, after) {
  return [...new Set([...after.keys(), ...before.keys()])]
    .filter((url) => before.get(url) !== after.get(url))
    .sort((left, right) => left.localeCompare(right, 'en'));
}

/**
 * @param {string[]} urls
 * @param {Map<string, string>} published
 * @param {string | undefined} key
 * @param {typeof fetch} [request]
 */
export async function submitChanges(urls, published, key, request = fetch) {
  if (!key || !/^[a-zA-Z0-9-]{8,128}$/.test(key)) {
    throw new Error('Set a valid TTSNATIVE_INDEXNOW_KEY before submitting.');
  }
  if (urls.length === 0) return 'No changed URLs.';
  const keyLocation = origin + '/' + key + '.txt';
  const get = (/** @type {string} */ url) =>
    request(url, { redirect: 'manual', signal: AbortSignal.timeout(12_000) });
  const ownership = await get(keyLocation);
  if (!ownership.ok || (await ownership.text()).trim() !== key) {
    throw new Error('The live ownership file did not match. Check the key and site deployment.');
  }
  for (const url of urls) {
    if (new URL(url).origin !== origin)
      throw new Error('Only ttsnative.com pages can be submitted.');
    const live = await get(url);
    const expected = published.get(url);
    const correct =
      expected === undefined
        ? [301, 308, 404, 410].includes(live.status)
        : live.ok && (await live.text()) === expected;
    if (!correct) throw new Error('Live page has not caught up with the snapshot: ' + url);
  }
  const response = await request(endpoint, {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: new URL(origin).host, key, keyLocation, urlList: urls }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error('IndexNow responded with HTTP ' + response.status);
  return 'IndexNow received ' + urls.length + ' change(s), HTTP ' + response.status + '.';
}

async function main() {
  const [before, after, flag, ...extra] = process.argv.slice(2);
  if (!before || !after || (flag !== undefined && flag !== '--submit') || extra.length) {
    throw new Error('Usage: node scripts/site/indexnow.mjs BEFORE_DIR AFTER_DIR [--submit]');
  }
  const published = snapshot(after);
  const urls = changedPages(snapshot(before), published);
  if (flag === '--submit') {
    console.log(await submitChanges(urls, published, process.env.TTSNATIVE_INDEXNOW_KEY));
  } else {
    console.log(JSON.stringify({ host: new URL(origin).host, urlList: urls }, null, 2));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'IndexNow preparation failed.');
    process.exitCode = 1;
  }
}
