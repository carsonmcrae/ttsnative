// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Limit the Android editions to the capabilities reviewed for playback and billing.
 * Scope: Check the resolved release APK using the installed Android SDK's permission report.
 * Does NOT belong: Requesting runtime permissions or configuring a subscription.
 */

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { BootstrapError } from '../lib/log.mjs';
/** @param {string} dump @param {string} [edition] */
export function verifyPermissions(dump, edition = 'play') {
  if (!['play', 'light', 'test-pro'].includes(edition))
    throw new BootstrapError('Unknown Android edition.');
  const expected = new Set([
    'android.permission.FOREGROUND_SERVICE',
    'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
  ]);
  if (edition === 'play') {
    expected.add('android.permission.ACCESS_NETWORK_STATE');
    expected.add('android.permission.INTERNET');
    expected.add('com.android.vending.BILLING');
    expected.add('com.ttsnative.reader.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION');
  }
  const used = dump.split(/\r?\n/).filter((line) => line.trimStart().startsWith('uses-permission'));
  for (const line of used) {
    const permission = /^uses-permission: name='([^']+)'/.exec(line.trim())?.[1];
    if (!permission || !expected.delete(permission))
      throw new BootstrapError('Unapproved permission in the Android APK.');
  }
  const app = edition === 'test-pro' ? 'com.ttsnative.reader.testpro' : 'com.ttsnative.reader';
  const packages = dump.split(/\r?\n/).filter((line) => line.startsWith('package:'));
  if (expected.size || packages.length !== 1 || packages[0] !== 'package: ' + app)
    throw new BootstrapError('Unexpected Android package or missing permissions.');
}

/** @param {string} tree */
export function verifyPlaybackService(tree) {
  const services = tree
    .split(/^\s*E: /m)
    .filter(
      (item) =>
        item.startsWith('service ') && item.includes('"com.ttsnative.reader.PlaybackService"'),
    );
  const [player] = services;
  if (
    services.length !== 1 ||
    !player ||
    !/android:exported\(0x[\da-f]+\)=false\b/i.test(player) ||
    !/android:foregroundServiceType\(0x[\da-f]+\)=(?:0x0*2|2)\b/i.test(player)
  )
    throw new BootstrapError(
      'Only a private media playback service may narrate in the background.',
    );
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [, , permissions, edition, tree] = process.argv;
  if (!permissions || !edition || !tree)
    throw new BootstrapError('Supply permissions, edition and manifest.');
  verifyPermissions(readFileSync(permissions, 'utf8'), edition);
  verifyPlaybackService(readFileSync(tree, 'utf8'));
}
