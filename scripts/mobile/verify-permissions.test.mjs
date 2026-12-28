// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the Play manifest permission guard.
 * Scope: Missing or unexpected permissions and app identity.
 * Does NOT belong: Granting access or performing a checkout.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyPermissions } from './verify-permissions.mjs';
test('store build rejects missing billing, extra permissions and test packages', () => {
  const dump = `package: com.ttsnative.reader
uses-permission: name='com.android.vending.BILLING'
uses-permission: name='com.ttsnative.reader.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'
uses-permission: name='android.permission.INTERNET'
uses-permission: name='android.permission.ACCESS_NETWORK_STATE'`;
  verifyPermissions(dump);
  for (const bad of [
    dump.replace(/uses-permission: .*BILLING'/, ''),
    dump + "\nuses-permission-sdk-23: name='android.permission.CAMERA'",
    dump.replace('reader', 'reader.testpro'),
    dump.replace('INTERNET', 'ACCESS_FINE_LOCATION'),
  ])
    assert.throws(() => verifyPermissions(bad));
});
