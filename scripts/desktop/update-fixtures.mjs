// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Seed and compare the disposable Windows A-to-B updater's actual library data.
 * Scope: The real server API for documents, anchored comments, current and historical drafts,
 *   custom voice blends, preferences, and a restored copy of the verified portable archive.
 * Does NOT belong: Executing an update or changing an active user's library.
 */
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const PREFERENCES = '/api/preferences';
const MANUSCRIPTS = '/api/manuscripts';
const BLENDS = '/api/voice-profiles/blends';
const HEADERS = { 'content-type': 'application/json', 'x-ltts-client': 'update-test' };

/** @param {string} origin @param {string} resource @param {string} [method] @param {unknown} [body] */
async function json(origin, resource, method, body) {
  const verb = method ?? 'GET';
  const response = await fetch(new URL(resource, origin), {
    method: verb,
    headers: HEADERS,
    body: JSON.stringify(body),
  });
  assert.ok(response.ok, `${verb} ${resource} answered HTTP ${response.status}`);
  return response.json();
}

/** @param {string} origin @param {string[]} resources */
function snapshot(origin, resources) {
  return Promise.all(resources.map((resource) => json(origin, resource)));
}

/** @param {string} origin */
export async function seedUpdateLibrary(origin) {
  const document = /** @type {{ id: string }} */ (
    await json(origin, '/api/documents/text', 'POST', {
      title: 'Kept across updates',
      text: 'This document must survive the update.',
    })
  );
  const reader = `/api/documents/${document.id}`;
  await json(origin, `${reader}/comments`, 'POST', {
    body: 'Keep this exact annotation and its anchor.',
    sectionIndex: 0,
    paragraphIndex: 0,
    quote: 'This document',
    quoteOffset: 0,
  });
  const draft =
    /** @type {{ id: string, title: string, revision: number, chapters: { id: string, title: string }[] }} */ (
      await json(origin, MANUSCRIPTS, 'POST', { title: 'An updater acceptance draft' })
    );
  const manuscript = `${MANUSCRIPTS}/${draft.id}`;
  const saveDraft = (/** @type {number} */ revision, /** @type {string} */ text) =>
    json(origin, manuscript, 'PUT', {
      title: draft.title,
      author: 'Test Author',
      revision,
      chapters: [{ ...draft.chapters[0], text }],
    });
  const earlier = /** @type {{ revision: number }} */ (
    await saveDraft(draft.revision, 'An early **chapter** that must remain in history.')
  );
  await saveDraft(earlier.revision, 'The final *chapter* must also survive the update.');
  const blend = /** @type {{ voiceId: string }} */ (
    await json(origin, BLENDS, 'POST', {
      name: 'Updater acceptance blend',
      parts: [
        { voiceId: 'kokoro:af_heart', weight: 40 },
        { voiceId: 'kokoro:af_bella', weight: 60 },
      ],
    })
  );
  const preferences = /** @type {Record<string, unknown>} */ (await json(origin, PREFERENCES));
  await json(origin, PREFERENCES, 'PUT', {
    ...preferences,
    defaultVoiceId: blend.voiceId,
    playbackRate: 1.4,
  });
  const resources = [
    '/api/documents',
    `${reader}/sections/0`,
    `${reader}/comments`,
    manuscript,
    `${manuscript}/revisions`,
    `${manuscript}/revisions/${earlier.revision}`,
    BLENDS,
    PREFERENCES,
  ];
  return { resources, before: await snapshot(origin, resources) };
}

/** @param {string} origin @param {Awaited<ReturnType<typeof seedUpdateLibrary>>} library */
export async function verifyUpdateLibrary(origin, library) {
  const after = await snapshot(origin, library.resources);
  // Compare per endpoint so any loss identifies the owning operation, without logging content.
  for (const [index, resource] of library.resources.entries()) {
    assert.ok(
      isDeepStrictEqual(after[index], library.before[index]),
      `${resource} changed after the update`,
    );
  }
}

/** @param {string} origin @param {string} archive @param {string} savedCopy */
export async function restoreUpdateBackup(origin, archive, savedCopy) {
  const verified = /** @type {{ contents: Record<string, number> }} */ (
    await json(origin, `/api/recovery/archives/${archive}/verify`, 'POST')
  );
  const response = await fetch(new URL('/api/recovery/archives/restore-upload', origin), {
    method: 'POST',
    headers: { ...HEADERS, 'content-type': 'application/zip' },
    body: readFileSync(savedCopy),
  });
  assert.equal(response.status, 201, 'the externally saved ZIP restores after the update');
  const recovered = /** @type {{ directory: string }} */ (await response.json());
  const restored = statSync(path.join(recovered.directory, 'ltts.sqlite3'));
  assert.equal(
    restored.size,
    verified.contents['ltts.sqlite3'],
    'the separate library contains the verified database from the saved archive',
  );
  return recovered.directory;
}
