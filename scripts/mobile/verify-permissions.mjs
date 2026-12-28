// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Limit the Play build to the storefront permissions reviewed for the Android reader.
 * Scope: Check the resolved release APK using the installed Android SDK's permission report.
 * Does NOT belong: Requesting runtime permissions or configuring a subscription.
 */

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { BootstrapError } from '../lib/log.mjs';
/** @param {string} dump */
export function verifyPermissions(dump) {
  const expected = new Set([
    'android.permission.ACCESS_NETWORK_STATE',
    'android.permission.INTERNET',
    'com.android.vending.BILLING',
    'com.ttsnative.reader.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION',
  ]);
  const used = dump.split(/\r?\n/).filter((line) => line.trimStart().startsWith('uses-permission'));
  for (const line of used) {
    const permission = /^uses-permission: name='([^']+)'/.exec(line.trim())?.[1];
    if (!permission || !expected.delete(permission))
      throw new BootstrapError('Unapproved permission in the Play APK.');
  }
  if (expected.size || !/^package: com\.ttsnative\.reader\r?$/m.test(dump))
    throw new BootstrapError('Unexpected Play package or missing billing permissions.');
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (!process.argv[2]) throw new BootstrapError('Supply the SDK permission report.');
  verifyPermissions(readFileSync(process.argv[2], 'utf8'));
}
