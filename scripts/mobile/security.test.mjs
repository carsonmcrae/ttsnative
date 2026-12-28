// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Fail when phone builds gain an unreviewed package source.
 * Scope: Check native manifests and dependency admission rules.
 * Does NOT belong: Signing or downloading SDKs.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditMobile, checkNativeSources } from './security.mjs';
test('phone clients use SDK frameworks only', () => {
  auditMobile();
  const base = 'dependencies: []';
  const policy = 'RepositoriesMode.FAIL_ON_PROJECT_REPOS';
  assert.throws(
    () => checkNativeSources('dependencies: [.package(url:"remote")]', '', policy),
    /Swift/,
  );
  assert.throws(
    () => checkNativeSources(base, 'repositories { mavenCentral() }', policy),
    /Android/,
  );
  assert.throws(() => checkNativeSources(base, '', ''), /Android/);
});
