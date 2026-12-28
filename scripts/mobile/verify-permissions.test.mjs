// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the permission and service checks across all Android builds.
 * Scope: Missing or unexpected permissions and app identity.
 * Does NOT belong: Granting access or performing a checkout.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyPermissions, verifyPlaybackService } from './verify-permissions.mjs';
const offline =
  "package: com.ttsnative.reader\nuses-permission: name='android.permission.FOREGROUND_SERVICE'\nuses-permission: name='android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK'";
test('offline packages only use foreground media playback', () => {
  verifyPermissions(offline, 'light');
  verifyPermissions(offline.replace('reader', 'reader.testpro'), 'test-pro');
  for (const dump of [
    offline.replace('MEDIA_PLAYBACK', 'LOCATION'),
    offline + "\nuses-permission: name='android.permission.INTERNET'",
    offline.split('\n').slice(0, 2).join('\n'),
  ]) {
    assert.throws(() => verifyPermissions(dump, 'light'));
  }
  assert.throws(() => verifyPermissions(offline, 'test-pro'));
  assert.throws(() => verifyPermissions(offline, 'development'));
});
test('the media service must be private and have a single declared purpose', () => {
  const service =
    '  E: service (line=6)\n    A: android:name(0x01010003)="com.ttsnative.reader.PlaybackService"\n    A: android:exported(0x01010010)=false\n    A: android:foregroundServiceType(0x01010599)=0x00000002';
  verifyPlaybackService(service);
  for (const invalid of [
    service.replace('false', 'true'),
    service.replace('PlaybackService', 'AnotherService'),
    service.replace('00000002', '00000022'),
    service + '\n' + service,
  ]) {
    assert.throws(() => verifyPlaybackService(invalid));
  }
});
test('store build rejects missing billing, extra permissions and test packages', () => {
  const dump =
    offline +
    `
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
