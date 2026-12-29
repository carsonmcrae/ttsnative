// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep the fast Windows path conservative across release and code changes.
 * Scope: Simulated Git history and production version templates.
 * Does NOT belong: Certifying actual upgrades.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fullTrialReason } from './trial-scope.mjs';
import { onlyVersionChanged } from '../lib/version-files.mjs';

const previous = '2.9.0';
const next = '2.10.0';
const reader = 'apps/web/src/features/reader/ReaderPage.tsx';
const full = JSON.stringify({ format: 3, runs: { nsis: {}, 'nsis-2.1.0': {}, 'nsis-2.2.0': {} } });
const focused = JSON.stringify({
  format: 3,
  trialScope: 'focused',
  runs: { nsis: {} },
  channelBaselines: { nsis: { sourceVersion: '2.8.0' } },
});

/** @param {string|null} diff @param {string|null} [first] @param {string|null} [second] */
function reason(diff, first = full, second = full) {
  return fullTrialReason(previous, next, 'candidate', {
    run: (args) => (args[0] === 'merge-base' ? '' : diff),
    read: (tag, file) => {
      if (file.endsWith('data-preservation.json')) return tag.endsWith(previous) ? first : second;
      if (file === 'package.json')
        return '  "version": "' + (tag === 'candidate' ? next : previous) + '"';
      return null;
    },
  });
}

test('allows small web changes, documents, tests and release-only version writes', () => {
  const small = '10\t4\t' + reader + '\0';
  assert.equal(reason(small + '1\t1\tpackage.json\0-\t-\tdocs/art.png\0'), null);
  assert.equal(reason(small, focused), null);
  assert.equal(reason('5000\t0\tapps/web/src/features/library/new.test.tsx\0' + small), null);
  const before = '[project]\nversion = "2.9.0"\n';
  const after = before.replace(previous, next);
  assert.ok(onlyVersionChanged('apps/server/pyproject.toml', before, after, next));
  assert.ok(
    !onlyVersionChanged('apps/server/pyproject.toml', before, after + 'dependencies = []', next),
  );
  assert.ok(!onlyVersionChanged('package-lock.json', before, after, next));
});

test('missing history, repeated focused runs, major changes and unknown inputs force full trials', () => {
  assert.ok(fullTrialReason(previous, '3.0.0', 'candidate'));
  assert.ok(fullTrialReason(previous, next, 'candidate', { run: () => null }));
  for (const history of [null, '{', '{}', JSON.stringify({ format: 3, runs: { nsis: {} } })])
    assert.ok(reason('', history));
  assert.ok(reason('', focused, focused));
  assert.ok(reason(null));
  assert.ok(reason('unexpected'));
  assert.ok(reason('500\t1\t' + reader));
  assert.ok(reason('-\t-\t' + reader));
  assert.ok(
    reason(
      Array.from({ length: 13 }, (_, i) => '1\t0\t' + reader.replace('.tsx', i + '.tsx')).join(
        '\0',
      ),
    ),
  );
  for (const file of [
    'apps/server/src/ltts/migrations.py',
    'apps/desktop/src-tauri/Cargo.lock',
    'scripts/desktop/build.mjs',
    'apps/web/src/features/manuscripts/editor.tsx',
    'apps/web/src/api/types.ts',
    '.github/workflows/release.yml',
    'apps/web/src/features/reader/other.wasm',
    'unknown',
  ])
    assert.ok(reason('1\t2\t' + reader + '\0' + '1\t0\t' + file + '\0'), file);
});
