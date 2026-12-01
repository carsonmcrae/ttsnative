// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Prove that publication requires complete, candidate-bound installed upgrade evidence.
 * Scope: Missing, stale, simulated, mismatched, unverified and complete synthetic acceptance reports.
 * Does NOT belong: Assertions that these generated test records came from a real Windows installation.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { dataPreservationVerdict } from './data-preservation.mjs';
import { directSourceDigest, latestStorePackage, storeCatalogUrl } from './published-windows.mjs';

const hex = 'a'.repeat(64);
const commit = 'b'.repeat(40);
const version = '2.5.0';
const previous = '2.4.0';
/** @param {string} version */
const storeFullName = (version) => `CarsonMcRae.TTSNative_${version}.0_x64__ecs8pz4eqe1py`;
const store = {
  version: '2.3.0',
  fullName: storeFullName('2.3.0'),
  sha256: hex,
};
const published = {
  latestDirect: previous,
  installers: { '2.1.0': hex, '2.2.0': hex, '2.4.0': hex },
  store,
};
const candidatePackages = { nsis: 'c'.repeat(64), msix: 'd'.repeat(64) };
const channelBaselines = {
  nsis: { sourceVersion: previous, sha256: hex },
  msix: {
    sourceVersion: store.version,
    fullName: store.fullName,
    sha256: hex,
    catalogUrl: storeCatalogUrl,
  },
};

/** @param {Record<string,unknown>} [overrides] */
function evidence(overrides = {}) {
  const names = [
    'document-text',
    'bookmarks-progress',
    'annotations-casts',
    'pronunciations',
    'shelf',
    'voice-profiles-recordings',
    'export-output',
    'export-workspace',
    'preferences-integrations',
  ];
  const required = [
    'publishedPackageInstalled',
    'candidateUpdateApplied',
    'applicationRestarted',
    'referencesResolved',
    'sqliteIntegrity',
    'backupRestored',
    'restoredLibraryOpened',
    'migrationInterruptionRecovered',
    'failedLaunchRecovered',
    'insufficientSpaceHandled',
    'editHistoryAndCommentsRestored',
    'importedMediaRestored',
    'portableRestoreVerified',
    'installerRollbackVerified',
  ];
  return {
    method: 'installed-upgrade',
    result: 'passed',
    sourceVersion: previous,
    destinationVersion: version,
    candidateCommit: commit,
    channel: 'nsis',
    fixture: 'synthetic-gate-test',
    sourcePackageSha256: hex,
    migrationPath: [20, 21],
    comparisons: Object.fromEntries(
      names.map((name) => [name, { before: hex, after: hex, restored: hex, usable: true }]),
    ),
    checks: Object.fromEntries(required.map((name) => [name, true])),
    ...overrides,
  };
}

/** @param {Record<string,unknown>} [changes] @param {string} [changedRun] */
function input(changes = {}, changedRun = 'msix') {
  /** @type {Map<string, Buffer>} */
  const files = new Map();
  /** @type {Record<string,{file:string,sha256:string}>} */
  const runs = {};
  for (const [key, origin, channel, first] of /** @type {const} */ ([
    ['nsis', previous, 'nsis', 20],
    ['msix', store.version, 'msix', 17],
    ['nsis-2.1.0', '2.1.0', 'nsis', 16],
    ['nsis-2.2.0', '2.2.0', 'nsis', 17],
  ])) {
    const file = `preservation-${key?.replaceAll('.', '-')}.json`;
    const result = evidence({
      sourceVersion: origin,
      channel,
      candidatePackageSha256: candidatePackages[channel],
      migrationPath: Array.from({ length: 22 - first }, (_, i) => first + i),
      ...(key === 'msix'
        ? { sourcePackageFullName: store.fullName, sourceSignatureKind: 'Store' }
        : {}),
      ...(key === changedRun ? changes : {}),
    });
    const bytes = Buffer.from(JSON.stringify(result));
    files.set(file, bytes);
    runs[String(key)] = { file, sha256: createHash('sha256').update(bytes).digest('hex') };
  }
  return {
    version,
    previous,
    candidateMatches: (/** @type {string} */ id) => id === commit,
    published,
    reportText: JSON.stringify({
      format: 2,
      channelBaselines,
      candidatePackages,
      candidateCommit: commit,
      targetSchema: 21,
      runs,
    }),
    readEvidence: (/** @type {string} */ file) => files.get(file) ?? null,
  };
}

test('validates both current installation channels and retained migration boundaries', () => {
  assert.equal(dataPreservationVerdict(input()).ok, true);
});

test('rejects different candidate bytes in one historical NSIS trial', () => {
  const different = input({ candidatePackageSha256: 'e'.repeat(64) }, 'nsis-2.1.0');
  const verdict = dataPreservationVerdict(different);
  assert.equal(verdict.ok, false);
  assert.match(verdict.detail, /nsis-2\.1\.0/);
});

test('rejects simulated passes, broken restores and mismatched upgrades', () => {
  for (const change of [
    { method: 'simulated' },
    { checks: {} },
    { comparisons: {} },
    { channel: 'nsis' },
    { sourceVersion: '1.0.0' },
    { sourceSignatureKind: 'Developer' },
    { sourcePackageSha256: 'f'.repeat(64) },
    { sourcePackageFullName: 'other' },
    { migrationPath: [20, 22] },
    { result: 'blocked' },
    { candidatePackageSha256: 'missing' },
  ]) {
    assert.equal(dataPreservationVerdict(input(change)).ok, false, JSON.stringify(change));
  }
});

test('rejects stale evidence, absent artifacts, unexpected bytes, and malformed reports', () => {
  for (const change of [
    { candidateMatches: () => false },
    { previous: null },
    { published: null },
    { published: { ...published, store: { ...store, version: '2.4.0' } } },
    { published: { ...published, latestDirect: '2.5.0' } },
    { reportText: null },
    { reportText: '[' },
    { readEvidence: () => null },
    { readEvidence: () => Buffer.from('{}') },
  ]) {
    assert.equal(dataPreservationVerdict({ ...input(), ...change }).ok, false);
  }
});

test('matches the newest x64 Store package and rejects ambiguous or unauthenticated metadata', () => {
  const hash = Buffer.alloc(32, 170).toString('base64');
  const pkg = {
    PackageFullName: store.fullName,
    PackageFamilyName: 'CarsonMcRae.TTSNative_ecs8pz4eqe1py',
    PackageFormat: 'Msix',
    Hash: hash,
    HashAlgorithm: 'SHA256',
  };
  /** @param {unknown[]} packages */
  const catalog = (packages) => ({
    Product: {
      ProductId: '9PP3BKBDJP9R',
      DisplaySkuAvailabilities: [{ Sku: { Properties: { Packages: packages } } }],
    },
  });
  assert.deepEqual(latestStorePackage(catalog([pkg, pkg])), store);
  const later = { ...pkg, PackageFullName: storeFullName('2.4.0') };
  assert.equal(latestStorePackage(catalog([pkg, later]))?.version, '2.4.0');
  for (const malformed of [
    { HashAlgorithm: 'MD5' },
    { Hash: 'oops' },
    { PackageFamilyName: 'other' },
    { PackageFormat: 'exe' },
  ]) {
    assert.equal(latestStorePackage(catalog([{ ...pkg, ...malformed }])), null);
  }
  assert.equal(
    latestStorePackage(catalog([pkg, { ...pkg, Hash: Buffer.alloc(32).toString('base64') }])),
    null,
  );
});

test('checks exact published GitHub asset location and digest', () => {
  const name = 'TTSNative-Setup-2.4.0.exe';
  const asset = {
    name,
    browser_download_url:
      'https://github.com/carsonmcrae/ttsnative/releases/download/v2.4.0/' + name,
    digest: 'sha256:' + hex,
  };
  const release = { tag_name: 'v2.4.0', draft: false, prerelease: false, assets: [asset] };
  assert.equal(directSourceDigest(release, previous), hex);
  for (const overrides of [
    { draft: true },
    { prerelease: true },
    { tag_name: 'v2.3.0' },
    { assets: [] },
    { assets: [asset, asset] },
    { assets: [{ ...asset, browser_download_url: 'other' }] },
  ]) {
    assert.equal(directSourceDigest({ ...release, ...overrides }, previous), null);
  }
});
