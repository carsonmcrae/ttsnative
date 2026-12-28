// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Test native platform accountability for new features.
 * Scope: Exercise shared and isolated changes, including explicit exclusions.
 * Does NOT belong: Testing build output and store submission.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deliveryProblems } from './delivery.mjs';
test('features reach all clients or explain why a port is pending', () => {
  const text =
    '---\nmacos: changed\nios: changed\nandroid: changed\n---\n\n## New\n\n- Import an extra format.\n';
  const paths = ['apps/server/src/import.py', 'apps/mobile/src/main.tsx'];
  const problems = (input = text, files = paths) => deliveryProblems('example.md', input, files);
  assert.deepEqual(problems(), []);
  assert.deepEqual(problems(text.replace('New', 'Fixed'), []), []);
  assert.equal(problems(text, []).length, 3);
  assert.match(problems(text.replace('ios: changed', 'ios: limited: TODO'), paths).join(), /ios/);
  const apple = ['apps/web/src/page.tsx', 'apps/mobile/ios/MobileReader/Reader.swift'];
  assert.deepEqual(problems(text, [...apple, 'apps/mobile/android-play/src/Billing.java']), []);
  assert.match(problems(text, apple).join(), /android/);
  assert.deepEqual(
    problems(
      text.replace('android: changed', 'android: limited: waiting for operating system support'),
      apple,
    ),
    [],
  );
});
