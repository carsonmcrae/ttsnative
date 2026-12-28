// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Fail when phone builds gain an unreviewed package source.
 * Scope: Check native manifests, Gradle lock coverage and dependency admission rules.
 * Does NOT belong: Signing or downloading SDKs.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { playInventory } from './security-play.mjs';
import { auditMobile, checkNativeSources, checkProject } from './security.mjs';

test('the offline clients still use SDK frameworks only', () => {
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
  assert.throws(
    () =>
      checkNativeSources(
        base,
        "dependencies { implementation 'com.android.billingclient:billing:9.2.1' }",
        policy,
      ),
    /Android/,
  );
});

test('Xcode must load exactly the local reader package', () => {
  const local = 'XCLocalSwiftPackageReference; relativePath = "MobileReader";';
  checkProject(local);
  for (const other of [
    local.replace('"MobileReader"', '"../other"'),
    local + 'XCRemoteSwiftPackageReference',
    local + local,
    '',
  ]) {
    assert.throws(() => checkProject(other), /local Swift/);
  }
});

/** @param {string} file */
function playSource(file) {
  return readFileSync(new URL('../../apps/mobile/android-play/' + file, import.meta.url), 'utf8');
}

const build = playSource('build.gradle');
const settings = playSource('settings.gradle');
const lock = playSource('gradle.lockfile');

test('Play audit covers the Android plugin and every locked version, including transitive differences', () => {
  const inventory = auditMobile();
  assert.equal(inventory[0]?.name, 'com.android.tools.build:gradle');
  assert.ok(inventory.every((row) => row.gated && row.scope === 'Android Play'));
  const locked = lock.split(/\r?\n/).filter((row) => row.includes('=release'));
  assert.deepEqual(
    inventory.slice(1).map((row) => row.name + ':' + row.version + '=' + row.marker),
    locked,
  );
  for (const row of inventory)
    assert.deepEqual(row.query, {
      package: { ecosystem: 'Maven', name: row.name },
      version: row.version,
    });
});

test('the Play build accepts only the approved repositories, plugin and dependency with strict locks', () => {
  for (const changed of [
    settings.replace('google()', 'mavenLocal()'),
    settings.replace('FAIL_ON_PROJECT_REPOS', 'PREFER_PROJECT'),
    settings + '\nincludeBuild("other")',
  ])
    assert.throws(() => playInventory(build, changed, lock), /Google Maven/);
  for (const changed of [
    build.replace('com.android.application', 'another.plugin'),
    build.replace('billingclient:billing:', 'billingclient:billing-ktx:'),
    build.replace('LockMode.STRICT', 'LockMode.LENIENT'),
    build.replace('releaseCompileClasspath', 'debugCompileClasspath'),
    build + "\ndependencies { implementation 'another:package:1.0' }",
    build + "\napply from: 'extra.gradle'",
  ])
    assert.throws(() => playInventory(changed, settings, lock), /Play/);
});

test('reject stale, partial, ambiguous or non-release Maven inventories before querying OSV', () => {
  const billing = /^com\.android\.billingclient:billing:.*$/m;
  for (const invalid of [
    '',
    lock.replace('empty=', ''),
    lock.replace(billing, ''),
    lock.replace(
      billing,
      'com.android.billingclient:billing:0.0.1=releaseRuntimeClasspath,releaseCompileClasspath',
    ),
    lock.replace(billing, 'com.android.billingclient:billing:9.+=releaseRuntimeClasspath'),
    lock.replace(billing, '$&\n$&'),
    lock.replace(/^androidx\.core:core:.*$/m, ''),
    lock.replace('releaseRuntimeClasspath', 'debugRuntimeClasspath'),
    lock.replace('empty=', 'other:lib:1-SNAPSHOT=releaseRuntimeClasspath\nempty='),
  ])
    assert.throws(() => playInventory(build, settings, invalid), /Play|Maven/);
});
