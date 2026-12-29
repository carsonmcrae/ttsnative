// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise a packaged desktop runtime with a synthetic document on a clean CI machine.
 * Scope: Local inference, MP3 export, every route and built web asset, and version reporting.
 * Does NOT belong: Native app launch and cleanup, which vary by operating system.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { APP_ROUTES } from '../lib/app-routes.mjs';
import { repoRoot } from '../lib/paths.mjs';

const HEADERS = { 'content-type': 'application/json', 'x-ltts-client': 'smoke-test' };
const original = 'This sentence is read aloud. And so is this one.';
const corrected = 'This sentence is read aloud. The second sentence was corrected.';

/** @param {boolean} condition @param {string} message */
export function check(condition, message) {
  if (!condition) throw new Error(`FAILED: ${message}`);
  console.log(`✓ ${message}`);
}

/** @param {string} origin @param {string} version */
export async function journey(origin, version) {
  const engines = /** @type {{ id: string, status: string }[]} */ (
    await (await fetch(`${origin}/api/engines`)).json()
  );
  check(
    engines.find((engine) => engine.id === 'kokoro')?.status === 'ready',
    'the bundled Kokoro voice is ready without a download',
  );
  const preview = await fetch(`${origin}/api/voices/kokoro:af_heart/preview`, {
    method: 'POST',
    headers: HEADERS,
    body: JSON.stringify({ text: 'Hello from the TTSNative installer test.' }),
  });
  const audio = Buffer.from(await preview.arrayBuffer());
  check(preview.ok && audio.length > 20_000, `real speech was generated (${audio.length} bytes)`);
  const document = /** @type {{ id: string }} */ (
    await (
      await fetch(`${origin}/api/documents/text`, {
        method: 'POST',
        headers: HEADERS,
        body: JSON.stringify({
          title: 'Installer test',
          text: original,
        }),
      })
    ).json()
  );
  /** @typedef {{ id: string, status: string }} Job */
  const job = /** @type {Job} */ (
    await (
      await fetch(`${origin}/api/exports`, {
        method: 'POST',
        headers: HEADERS,
        body: JSON.stringify({
          documentId: document.id,
          voiceId: 'kokoro:af_heart',
          format: 'mp3',
        }),
      })
    ).json()
  );
  let status = job.status;
  for (
    let attempt = 0;
    attempt < 120 && !['succeeded', 'failed', 'canceled'].includes(status);
    attempt += 1
  ) {
    await sleep(1000);
    status = /** @type {Job} */ (await (await fetch(`${origin}/api/jobs/${job.id}`)).json()).status;
  }
  const mp3 = Buffer.from(
    await (await fetch(`${origin}/api/exports/${job.id}/download`)).arrayBuffer(),
  );
  check(
    status === 'succeeded' && mp3.length > 5_000,
    `an MP3 export finished (${mp3.length} bytes)`,
  );
  const page = await (await fetch(`${origin}/`)).text();
  check(page.includes('<div id="root"'), 'the reader UI is served by the bundled server');
  await servesThisBuild(origin, page, document.id, version);
  const edit = await fetch(`${origin}/api/documents/${document.id}/edits`, {
    method: 'POST',
    headers: HEADERS,
    body: JSON.stringify({
      expectedVersion: 0,
      sectionIndex: 0,
      paragraphIndex: 0,
      expectedText: original,
      text: corrected,
    }),
  });
  check(edit.ok, 'the packaged reader accepts a correction to the synthetic document');
  return document.id;
}

/** Check both exports after the packaged app restarts.
 * @param {string} origin @param {string} documentId */
export async function checkReadingCopy(origin, documentId) {
  const url = `${origin}/api/documents/${documentId}/document-export?format=`;
  const text = await fetch(url + 'txt', { headers: HEADERS });
  check(
    text.ok && (await text.text()).trim().endsWith(corrected),
    'the correction survives restart and exports as text',
  );
  const source = await fetch(url + 'source', { headers: HEADERS });
  check(
    source.ok && (await source.text()) === original,
    'the original text remains available separately',
  );
}

/** @param {Buffer | string} bytes */
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/**
 * The installed app serves exactly the web build this installer was made from (every file under
 * apps/web/dist, byte for byte) at every page of the app, and reports this build's version: the
 * desktop app and a browser on the computer get the same interface.
 * @param {string} origin @param {string} page the served start page @param {string} documentId @param {string} version
 */
async function servesThisBuild(origin, page, documentId, version) {
  const dist = path.join(repoRoot, 'apps', 'web', 'dist');
  const built = readFileSync(path.join(dist, 'index.html'), 'utf8');
  check(page === built, 'the start page is the one this installer was built with');
  // Every file, not only assets/: the music chunks, sound effects and icons are part of the build too.
  const files = readdirSync(dist, { recursive: true, encoding: 'utf8' })
    .map((file) => file.split(path.sep).join('/'))
    .filter((file) => statSync(path.join(dist, file)).isFile());
  const differ = [];
  for (const file of files) {
    const served = await fetch(`${origin}/${file.split('/').map(encodeURIComponent).join('/')}`);
    const bytes = Buffer.from(await served.arrayBuffer());
    if (!served.ok || sha256(bytes) !== sha256(readFileSync(path.join(dist, file))))
      differ.push(file);
  }
  const music = files.filter((file) => file.startsWith('music/')).length;
  const detail = differ.length ? ` (differ: ${differ.join(', ')})` : '';
  check(
    differ.length === 0,
    `all ${files.length} web files are served unchanged, ${music} of them music${detail}`,
  );
  const routes = APP_ROUTES.flatMap((page) => {
    if (page === '/help/:articleId?') return ['/help', '/help/dialogue-tags'];
    if (page === '/write/:manuscriptId?') return ['/write', `/write/${documentId}`];
    return [page.replace(':documentId', documentId)];
  });
  for (const route of ['/', ...routes]) {
    const response = await fetch(`${origin}${route}`);
    check(response.ok && (await response.text()) === built, `${route} opens the app`);
  }
  const health = /** @type {{ version: string }} */ (
    await (await fetch(`${origin}/api/health`)).json()
  );
  check(health.version === version, `the app reports version ${version}`);
}
