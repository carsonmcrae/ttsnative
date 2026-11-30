// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Catch missing or stale credits in the staged Windows runtime.
 * Scope: The web and font notices, and the credits shipped with music and the Explore catalog.
 * Does NOT belong: Assembling the runtime or checking individual dependencies' license policies.
 */
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { repoRoot } from '../lib/paths.mjs';
import { verifyBundledNotices } from './notices.mjs';

test('the staged runtime carries current credits and nonempty generated web notices', (t) => {
  const runtime = mkdtempSync(path.join(tmpdir(), 'ttsnative-notices-'));
  t.after(() => rmSync(runtime, { recursive: true, force: true }));
  const web = path.join(runtime, 'web');
  const music = path.join(web, 'music');
  const library = path.join(runtime, 'python', 'Lib', 'site-packages', 'ltts', 'library');
  mkdirSync(music, { recursive: true });
  mkdirSync(library, { recursive: true });
  const webNotices = path.join(web, 'THIRD-PARTY-LICENSES.md');
  const fontNotices = path.join(web, 'FONT-LICENSES.txt');
  const bookCredits = path.join(library, 'CREDITS.md');
  writeFileSync(webNotices, 'Bundled JavaScript package license\n');
  writeFileSync(fontNotices, 'Bundled font license\n');
  copyFileSync(
    path.join(repoRoot, 'apps/web/public/music/CREDITS.md'),
    path.join(music, 'CREDITS.md'),
  );
  copyFileSync(path.join(repoRoot, 'apps/server/src/ltts/library/CREDITS.md'), bookCredits);
  assert.doesNotThrow(() => verifyBundledNotices(runtime));

  writeFileSync(bookCredits, 'Old catalog credits\n');
  assert.throws(() => verifyBundledNotices(runtime), /staged .*library\/CREDITS\.md differs/);
  rmSync(fontNotices);
  assert.throws(() => verifyBundledNotices(runtime), /ENOENT.*FONT-LICENSES\.txt/);
  writeFileSync(fontNotices, '\n');
  assert.throws(() => verifyBundledNotices(runtime), /empty web\/FONT-LICENSES\.txt/);
});
