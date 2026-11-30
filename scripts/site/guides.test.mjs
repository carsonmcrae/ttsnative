// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Ensure public guides are useful and match the published application.
 * Scope: Canonical guide links, limits, and release-gated excerpts shared with Help.
 * Does NOT belong: Sitemap, crawler or deployment validation.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderPublicGuides } from './guides.mjs';
import { dropUnreleased, keepUnreleased } from './releases.mjs';

const pages = renderPublicGuides();

test('every canonical guide has a homepage entry, practical steps and relevant documentation', () => {
  const all = pages.find(({ kind }) => kind === 'collection');
  assert.ok(all);
  const guides = pages.filter(({ kind }) => kind === 'article');
  assert.equal(guides.length, 7);
  assert.equal(new Set(guides.map(({ page }) => page)).size, guides.length);
  for (const { page, html } of guides) {
    const canonical = '%BASE_URL%/' + page.replace(/index\.html$/, '');
    assert.ok(html.includes('<link rel="canonical" href="' + canonical + '"'));
    assert.ok(all.html.includes('href="' + canonical + '"'));
    assert.ok(html.includes('Documentation'));
    assert.ok(html.includes('Related guides'));
    const instructions = dropUnreleased(html).split('<h2>How to get started</h2>')[1];
    const ordered = instructions?.split('</ol>')[0] ?? '';
    assert.equal(ordered.split('<li>').length - 1, 3, 'guide has a complete workflow: ' + page);
  }
});

test('published 2.3 guide content excludes 2.4 commands and offers accurate workarounds', () => {
  const content = pages.map(({ html }) => html).join('\n');
  const shipped = dropUnreleased(content);
  const preview = keepUnreleased(content);
  for (const feature of [
    'Review a scanned PDF',
    'Clear library dictionary',
    'Batch export can queue',
    'Clear custom dialogue tags',
    'Model Context Protocol (MCP)',
  ]) {
    assert.equal(shipped.includes(feature), false, 'unreleased capability: ' + feature);
    assert.ok(preview.includes(feature), 'future guide instructions missing: ' + feature);
  }
  assert.ok(shipped.includes('use an OCR tool to create a searchable PDF'));
  const issue = [...shipped.matchAll(/<a\b[^>]*\shref="([^"]+)"/gi)].find(
    (match) => match[1] === 'https://github.com/carsonmcrae/ttsnative/issues/116',
  );
  assert.ok(issue);
  assert.ok(shipped.includes('4,000 characters per request'));
});
