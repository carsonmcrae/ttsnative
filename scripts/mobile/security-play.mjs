// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Audit the exact Android Play packages resolved by Gradle.
 * Scope: Admit one store SDK and plugin, then check both locked release classpaths against OSV.
 * Does NOT belong: Resolving a replacement dependency graph or editing the lock.
 */

import { BootstrapError } from '../lib/log.mjs';

const billing = 'com.android.billingclient:billing';
const compile = 'releaseCompileClasspath';
const runtime = 'releaseRuntimeClasspath';

// Only the store build can resolve third-party packages. Gradle verifies the graph itself in CI.
/** @param {string} source */
function declarations(source) {
  return source.replace(/\/\*[\s\S]*?\*\/|^[ \t]*\/\/.*$/gm, '').replace(/\s/g, '');
}

/** @param {string} build @param {string} settings */
function checkPlayBuild(build, settings) {
  const repos = 'repositories{google()mavenCentral()}';
  const expectedSettings =
    'pluginManagement{' +
    repos +
    '}' +
    'dependencyResolutionManagement{repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)' +
    repos +
    "}rootProject.name='TTSNativePlay'";
  if (declarations(settings) !== expectedSettings)
    throw new BootstrapError('Play requires only Google Maven and Maven Central in settings.');

  const source = declarations(build);
  const plugin = /plugins\{id'com\.android\.application'version'(\d+\.\d+\.\d+)'\}/.exec(source);
  const dependency =
    /dependencies\{implementation'com\.android\.billingclient:billing:(\d+\.\d+\.\d+)'\}/.exec(
      source,
    );
  if (!plugin?.[1] || !dependency?.[1])
    throw new BootstrapError(
      'Pin the Android application plugin and Play Billing to exact releases.',
    );

  const lock =
    'dependencyLocking{lockMode=LockMode.STRICT}' +
    "configurations.configureEach{if(namein['releaseRuntimeClasspath','releaseCompileClasspath'])" +
    '{resolutionStrategy.activateDependencyLocking()}}';
  const remaining = source.replace(plugin[0], '').replace(dependency[0], '').replace(lock, '');
  if (
    !source.includes(lock) ||
    /plugins|dependencies|implementation|repositories|buildscript|classpath|resolutionStrategy|dependencyLocking|lockMode|applyfrom|applyplugin|flatDir|https?:|files\(|fileTree\(/.test(
      remaining,
    )
  )
    throw new BootstrapError(
      'Play requires strict release locks and only the approved package declarations.',
    );
  return { plugin: plugin[1], billing: dependency[1] };
}

/** @param {string} name @param {string} version @param {string} marker
 * @returns {import('../lib/advisory-inventory.mjs').InventoryEntry} */
function mavenPackage(name, version, marker) {
  return {
    name,
    version,
    marker,
    scope: 'Android Play',
    gated: true,
    query: { package: { ecosystem: 'Maven', name }, version },
  };
}

/** @param {string} build @param {string} settings @param {string} lock */
export function playInventory(build, settings, lock) {
  const versions = checkPlayBuild(build, settings);
  const packages = [
    mavenPackage('com.android.tools.build:gradle', versions.plugin, 'build plugin'),
  ];
  const rows = lock.split(/\r?\n/).filter((line) => line && !line.startsWith('#'));
  if (rows.pop() !== 'empty=') throw new BootstrapError('Incomplete Android Play lockfile.');
  /** @type {Map<string, Map<string, string>>} */
  const paths = new Map([
    [compile, new Map()],
    [runtime, new Map()],
  ]);
  for (const line of rows) {
    const match = /^([\w.-]+:[\w.-]+):(\d[\w.-]*)=([a-zA-Z,]+)$/.exec(line);
    if (!match?.[1] || !match[2] || !match[3] || /snapshot/i.test(match[2]))
      throw new BootstrapError('Expected an exact Maven version in the Android Play lockfile.');
    const name = match[1],
      version = match[2],
      marker = match[3];
    for (const configuration of marker.split(',')) {
      const selected = paths.get(configuration);
      if (!selected || selected.has(name))
        throw new BootstrapError('Unexpected classpath or duplicate Play package in the lockfile.');
      selected.set(name, version);
    }
    packages.push(mavenPackage(name, version, marker));
  }
  for (const path of paths.values()) {
    if (path.get(billing) !== versions.billing || !path.has('androidx.core:core'))
      throw new BootstrapError(
        'Both release classpaths must lock Play Billing and its dependencies.',
      );
  }
  return packages;
}
