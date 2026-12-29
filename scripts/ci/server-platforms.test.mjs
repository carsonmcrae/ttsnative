// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify which PRs can avoid duplicate server platform runs.
 * Scope: Git event, complete merge diff, renamed files and failed history lookups.
 * Does NOT belong: Production version selection or release acceptance.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serverPlatforms } from './server-platforms.mjs';

const base = 'd'.repeat(40);
const all = ['ubuntu-24.04', 'ubuntu-24.04-arm', 'windows-2025', 'macos-15'];
const ui = 'apps/web/src/features/library/LibraryList.tsx\0.changes/select.md\0';

test('PRs with presentation changes still run the complete server suite on Linux', () => {
  for (const change of [
    ui,
    'docs/readiness/2.9.0/acceptance.md\0',
    'README.md\0scripts/site/build-site.mjs\0site/blog/index.html\0',
    'apps/mobile/src/main.tsx\0tests/visual/baselines/reader.png\0',
  ]) {
    const actual = serverPlatforms('pull_request', base, (sha) => {
      assert.equal(sha, base);
      return change;
    });
    assert.deepEqual(actual, ['ubuntu-24.04']);
  }
});

test('main, manual runs, mixed changes and incomplete comparisons use every platform', () => {
  for (const event of ['push', 'workflow_dispatch', undefined])
    assert.deepEqual(
      serverPlatforms(event, base, () => ui),
      all,
    );
  for (const sha of [undefined, '', 'HEAD', '--stat'])
    assert.deepEqual(
      serverPlatforms('pull_request', sha, () => ui),
      all,
    );
  for (const change of [
    '',
    ui.slice(0, -1),
    'apps/server/src/ltts/db.py\0' + ui,
    ui + 'scripts/setup.mjs\0',
    ui + 'apps/desktop/src-tauri/Cargo.lock\0',
    ui + 'package-lock.json\0',
    ui + '.github/workflows/ci.yml\0',
    'docs.md\0',
    'apps/web/package.json\0',
    'scripts/ci/server-platforms.mjs\0',
    'apps/server/old.py\0docs/new.py\0',
  ])
    assert.deepEqual(
      serverPlatforms('pull_request', base, () => change),
      all,
    );
  assert.deepEqual(
    serverPlatforms('pull_request', base, () => {
      throw new Error('Git unavailable');
    }),
    all,
  );
});
