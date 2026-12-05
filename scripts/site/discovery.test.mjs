// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep the homepage's search metadata in step with its visible download choices.
 * Scope: The canonical site address, Windows installer, official links and source-only builds.
 * Does NOT belong: Publishing the site or validating search-engine rankings.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fillHomeDiscovery } from './discovery.mjs';

const HOME = 'https://example.invalid';
const TEMPLATE = '<meta name="description" content="%HOME_SUMMARY%" /><!-- discovery:home -->';
const LISTING = { url: 'https://apps.microsoft.com/detail/9PP3BKBDJP9R' };

/** @param {string} html */
function graph(html) {
  const content = html.split('<script type="application/ld+json">\n')[1];
  assert.ok(content);
  return JSON.parse(content.slice(0, content.indexOf('\n</script>')))['@graph'];
}

test('the app metadata describes the published installer and Store listing', () => {
  const installer = {
    version: '2.3.0',
    url: 'https://example.invalid/installers/TTSNative-Setup-2.3.0.exe',
    size: 100_000_000,
    date: '2026-11-17',
    checksums: null,
  };
  const html = fillHomeDiscovery(TEMPLATE, HOME, installer, LISTING);
  const [website, app] = graph(html);
  assert.equal(website['@type'], 'WebSite');
  assert.equal(website.name, 'TTSNative');
  assert.equal(website.url, HOME + '/');
  assert.equal(website.about['@id'], app['@id']);
  assert.equal(app['@type'], 'SoftwareApplication');
  assert.match(html, /content="Read pasted text aloud.*browser voices.*Windows 11 app for offline/);
  assert.match(app.description, /Windows 11 text-to-speech.*offline with installed voices/);
  assert.doesNotMatch(app.description, /browser voices/);
  assert.equal(app.softwareVersion, installer.version);
  assert.equal(app.downloadUrl, installer.url);
  assert.ok(app.sameAs.includes(LISTING.url));
  assert.equal(app.offers.price, 0);
  assert.equal(app.offers.url, HOME + '/install/');
  assert.equal(app.aggregateRating, undefined);
});

test('the Store listing is published independently of direct installer metadata', () => {
  const [website, app] = graph(fillHomeDiscovery(TEMPLATE, HOME, null, LISTING));
  assert.equal(website.url, HOME + '/');
  assert.equal(app.offers.url, HOME + '/install/');
  assert.deepEqual(app.sameAs, ['https://github.com/carsonmcrae/ttsnative', LISTING.url]);
  assert.equal(app.softwareVersion, undefined);
  assert.equal(app.downloadUrl, undefined);
  const [, unlisted] = graph(fillHomeDiscovery(TEMPLATE, HOME, null, null));
  assert.deepEqual(unlisted.sameAs, ['https://github.com/carsonmcrae/ttsnative']);
});
