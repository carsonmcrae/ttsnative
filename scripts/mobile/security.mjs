// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Audit the phone modules as part of the advisory gate.
 * Scope: Keep iOS and offline Android platform-only and audit the Play release classpaths.
 * Does NOT belong: Approving new dependencies or suppressing advisory reports.
 */

import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../lib/paths.mjs';
import { BootstrapError } from '../lib/log.mjs';
import { playInventory } from './security-play.mjs';

/** @param {string} apple @param {string} android @param {string} settings */
export function checkNativeSources(apple, android, settings) {
  if (
    !/dependencies:\s*\[\s*\]/.test(apple) ||
    /\.package\s*\(|\.binaryTarget\s*\(|\.plugin\s*\(|https?:/.test(apple)
  )
    throw new BootstrapError('Swift libraries require locked inventory and advisory coverage.');
  if (
    !settings.includes('RepositoriesMode.FAIL_ON_PROJECT_REPOS') ||
    /\b(?:dependencies|plugins|buildscript|repositories|flatDir|classpath\s+['"]|apply\s+from)\b|https?:/.test(
      android + '\n' + settings,
    )
  )
    throw new BootstrapError('Android packages require Maven advisory coverage.');
}
/** @param {string} project */
export function checkProject(project) {
  const references = project.match(/XC\w*SwiftPackageReference/g) ?? [];
  if (
    references.length !== 1 ||
    !/XCLocalSwiftPackageReference\s*;\s*relativePath\s*=\s*"MobileReader"\s*;/.test(project) ||
    /repositoryURL|XCRemoteSwiftPackageReference|XCSwiftPackageProductDependency[^}]*\bplugin:|https?:/.test(
      project,
    )
  ) {
    throw new BootstrapError('The iPhone target can only load its reviewed local Swift package.');
  }
}

export function auditMobile() {
  const folder = path.join(repoRoot, 'apps', 'mobile');
  /** @param {string} key */
  const source = (key) => readFileSync(path.join(folder, key), 'utf8');
  checkProject(source('ios/TTSNative.xcodeproj/project.pbxproj'));
  checkNativeSources(
    source('ios/MobileReader/Package.swift'),
    source('android/build.gradle'),
    source('android/settings.gradle'),
  );
  for (const dir of ['ios', 'android', 'android-play']) {
    const files = readdirSync(path.join(folder, dir), { recursive: true, encoding: 'utf8' });
    if (
      files.some(
        (name) =>
          !/(^|[\\/])(build|\.build|\.gradle)[\\/]/.test(name) &&
          /\.(?:aar|jar|framework|xcframework|dylib|so)$|Package\.resolved$/i.test(name),
      )
    )
      throw new BootstrapError('Untracked native binary or package lock in the phone project.');
  }
  return playInventory(
    source('android-play/build.gradle'),
    source('android-play/settings.gradle'),
    source('android-play/gradle.lockfile'),
  );
}
