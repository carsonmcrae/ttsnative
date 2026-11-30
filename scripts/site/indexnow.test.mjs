// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify changed-page detection and guard search notifications until pages are live.
 * Scope: Draft differences, unchanged URLs, ownership verification and submission payload.
 * Does NOT belong: Actual search-engine traffic or domain verification.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changedPages, submitChanges } from './indexnow.mjs';

const root = 'https://ttsnative.com';
const home = root + '/';
const newGuide = root + '/guides/author/';
const removed = root + '/guides/old/';
const keep = root + '/releases.html';
const key = 'test-key-123';
const before = new Map([
  [home, 'Before'],
  [keep, 'Same'],
  [removed, 'Old guide'],
]);
const after = new Map([
  [home, 'After'],
  [keep, 'Same'],
  [newGuide, 'Live guide'],
]);

test('finds additions, edits and removals but leaves identical pages out', () => {
  assert.deepEqual(changedPages(before, after), [home, newGuide, removed]);
  assert.deepEqual(changedPages(after, after), []);
});

test('no notification until ownership and live content match', async () => {
  /** @type {{ url: string; body: unknown }[]} */
  const posted = [];
  const verify = (/** @type {boolean} */ stale, /** @type {boolean} */ wrongKey) =>
    /** @type {typeof fetch} */ (
      async (input, init) => {
        if (typeof input !== 'string') throw new TypeError('Expected a URL string');
        const url = input;
        if (init?.method === 'POST') {
          if (typeof init.body !== 'string') throw new TypeError('Expected a JSON request body');
          posted.push({ url, body: JSON.parse(init.body) });
          return new Response(null, { status: 202 });
        }
        if (url.endsWith('.txt')) return new Response(wrongKey ? 'other' : key);
        if (url === removed) return new Response(null, { status: 410 });
        return new Response(stale ? 'Older site' : after.get(url));
      }
    );
  const changes = changedPages(before, after);
  await assert.rejects(
    submitChanges(changes, after, undefined, verify(false, false)),
    /TTSNATIVE_INDEXNOW_KEY/,
  );
  await assert.rejects(submitChanges(changes, after, key, verify(false, true)), /ownership file/);
  await assert.rejects(
    submitChanges(changes, after, key, verify(true, false)),
    /has not caught up/,
  );
  assert.equal(posted.length, 0);
  assert.match(await submitChanges(changes, after, key, verify(false, false)), /3 change/);
  assert.deepEqual(posted, [
    {
      url: 'https://api.indexnow.org/indexnow',
      body: {
        host: 'ttsnative.com',
        key,
        keyLocation: root + '/' + key + '.txt',
        urlList: changes,
      },
    },
  ]);
});
