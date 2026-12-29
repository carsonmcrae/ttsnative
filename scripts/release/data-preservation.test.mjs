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
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readReleases } from '../lib/releases.mjs';
import { dataPreservationVerdict } from './data-preservation.mjs';
import { directSourceDigest, latestStorePackage } from './published-windows.mjs';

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
};
const candidatePackages = { nsis: 'c'.repeat(64) };
const submission = 'e'.repeat(64);
const publishedUpgrade = { from: previous, to: version, sourceSchema: 20, targetSchema: 25 };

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

/**
 * @param {Record<string,unknown>} [changes]
 * @param {string} [changedRun]
 * @param {typeof publishedUpgrade} [upgrade]
 */
function input(changes = {}, changedRun = 'nsis', upgrade = publishedUpgrade) {
  const { from, to, sourceSchema, targetSchema } = upgrade;
  /** @type {Map<string, Buffer>} */
  const files = new Map();
  /** @type {Record<string,{file:string,sha256:string}>} */
  const runs = {};
  for (const [key, origin, first] of /** @type {const} */ ([
    ['nsis', from, sourceSchema],
    ['nsis-2.1.0', '2.1.0', 16],
    ['nsis-2.2.0', '2.2.0', 17],
  ])) {
    const file = `preservation-${key?.replaceAll('.', '-')}.json`;
    const result = evidence({
      sourceVersion: origin,
      destinationVersion: to,
      candidatePackageSha256: candidatePackages.nsis,
      migrationPath: Array.from({ length: targetSchema - first + 1 }, (_, i) => first + i),
      ...(key === changedRun ? changes : {}),
    });
    const bytes = Buffer.from(JSON.stringify(result));
    files.set(file, bytes);
    runs[String(key)] = { file, sha256: createHash('sha256').update(bytes).digest('hex') };
  }
  return {
    version: to,
    previous: from,
    readPublished: (/** @type {string} */ tag, /** @type {string} */ path) => {
      assert.equal(tag, 'refs/tags/v' + from);
      assert.equal(path, 'docs/readiness/' + from + '/data-preservation.json');
      // Script checks also run on shallow checkouts. Bind the prior report to the fixture EXE.
      const report = JSON.parse(readFileSync(new URL('../../' + path, import.meta.url), 'utf8'));
      report.candidatePackages.nsis = hex;
      return JSON.stringify(report);
    },
    candidateMatches: (/** @type {string} */ id) => id === commit,
    published: { latestDirect: from, installers: { ...published.installers, [from]: hex } },
    reportText: JSON.stringify({
      format: 3,
      channelBaselines: { nsis: { sourceVersion: from, sha256: hex } },
      candidatePackages,
      candidateCommit: commit,
      targetSchema,
      runs,
      artifactCertification: {
        runId: 1200,
        runAttempt: 1,
        tag: `v${to}-candidate.1`,
        files: {
          nsis: candidatePackages.nsis,
          updaterSignature: hex,
          updaterManifest: hex,
          runtimeManifest: hex,
          desktopSbom: hex,
          storeSubmission: submission,
        },
      },
    }),
    readEvidence: (/** @type {string} */ file) => files.get(file) ?? null,
  };
}

test('validates the direct upgrade boundaries before the Store accepts the upload', () => {
  assert.equal(dataPreservationVerdict(input()).ok, true);
});

test('focused trials still require one hash-bound, installed, restored upgrade and a reviewed scope', () => {
  const upgrade = { from: '2.9.0', to: '2.10.0', sourceSchema: 28, targetSchema: 28 };
  const { checks } = evidence();
  for (const key of [
    'migrationInterruptionRecovered',
    'insufficientSpaceHandled',
    'failedLaunchRecovered',
    'installerRollbackVerified',
  ])
    delete checks[key];
  /** @param {Record<string,unknown>} [result] @param {Record<string,unknown>} [overrides] */
  function focused(result = {}, overrides = {}) {
    const trial = input({ checks, ...result }, 'nsis', upgrade);
    const report = JSON.parse(trial.reportText);
    return {
      ...trial,
      fullTrialReason: () => null,
      reportText: JSON.stringify({
        ...report,
        runs: { nsis: report.runs.nsis },
        trialScope: 'focused',
        scopeReason: 'Library selection only.',
        featureCheck: 'Selected two matches and reopened both after restore.',
        ...overrides,
      }),
    };
  }
  const trial = focused();
  assert.equal(dataPreservationVerdict(trial).ok, true);
  for (const report of [
    null,
    '{',
    JSON.stringify({ format: 3, targetSchema: 28, candidatePackages: { nsis: submission } }),
    JSON.stringify({ format: 3, targetSchema: 27, candidatePackages: { nsis: hex } }),
    JSON.stringify({ format: 3, targetSchema: '28', candidatePackages: { nsis: hex } }),
  ]) {
    assert.equal(dataPreservationVerdict({ ...trial, readPublished: () => report }).ok, false);
  }
  for (const key of [...Object.keys(checks), 'installerRollbackVerified']) {
    assert.equal(
      dataPreservationVerdict(focused({ checks: { ...checks, [key]: false } })).ok,
      false,
      key,
    );
  }
  for (const override of [
    { scopeReason: ' ' },
    { featureCheck: null },
    { trialScope: 'skip' },
    { trialScope: 'full' },
    { trialScope: undefined },
    { targetSchema: 29 },
    { runs: {} },
  ])
    assert.equal(dataPreservationVerdict(focused({}, override)).ok, false);
  for (const result of [
    { method: 'simulation' },
    { candidatePackageSha256: hex },
    { comparisons: {} },
    { migrationPath: [27, 28] },
  ])
    assert.equal(dataPreservationVerdict(focused(result)).ok, false);
  assert.equal(dataPreservationVerdict({ ...trial, fullTrialReason: undefined }).ok, false);
  assert.equal(
    dataPreservationVerdict({ ...trial, fullTrialReason: () => 'Installer changed.' }).ok,
    false,
  );
  assert.equal(dataPreservationVerdict({ ...trial, readEvidence: () => null }).ok, false);
});

test('requires the published 2.5.0 library to start at schema 25 in a 2.6.0 trial', () => {
  const upgrade = { from: '2.5.0', to: '2.6.0', sourceSchema: 25, targetSchema: 28 };
  assert.equal(dataPreservationVerdict(input({}, 'nsis', upgrade)).ok, true);

  const verdict = dataPreservationVerdict(input({}, 'nsis', { ...upgrade, sourceSchema: 22 }));
  assert.equal(verdict.ok, false);
  assert.match(verdict.detail, /nsis\.$/);
});

test('a 2.6.0 to 2.6.1 upgrade keeps schema 28 and rejects a fictitious migration', () => {
  const patch = { from: '2.6.0', to: '2.6.1', sourceSchema: 28, targetSchema: 28 };
  assert.equal(dataPreservationVerdict(input({}, 'nsis', patch)).ok, true);
  for (const migrationPath of [[27, 28], [28, 28], [29], []]) {
    const verdict = dataPreservationVerdict(input({ migrationPath }, 'nsis', patch));
    assert.equal(verdict.ok, false);
    assert.match(verdict.detail, /nsis\.$/);
  }
});

test('2.7.0 recognizes the current Direct baseline without a migration', () => {
  const upgrade = { from: '2.6.1', to: '2.7.0', sourceSchema: 28, targetSchema: 28 };
  assert.equal(dataPreservationVerdict(input({}, 'nsis', upgrade)).ok, true);
  assert.equal(
    dataPreservationVerdict(input({ migrationPath: [28, 29] }, 'nsis', upgrade)).ok,
    false,
  );
});

test('the previous Direct release has a known starting schema before candidate preparation', () => {
  const [current, baseline] = readReleases().releases;
  assert.ok(current && baseline);
  const report = new URL(
    `../../docs/readiness/${baseline.version}/data-preservation.json`,
    import.meta.url,
  );
  const schema = JSON.parse(readFileSync(report, 'utf8')).targetSchema;
  assert.ok(Number.isSafeInteger(schema) && schema > 0);
  const upgrade = {
    from: baseline.version,
    to: current.version,
    sourceSchema: schema,
    targetSchema: schema,
  };
  const result = dataPreservationVerdict(input({}, 'nsis', upgrade));
  assert.ok(result.ok, `Check the published schema for ${baseline.version}: ${result.detail}`);
  for (const migrationPath of [[schema - 1, schema], [schema, schema], []]) {
    assert.equal(dataPreservationVerdict(input({ migrationPath }, 'nsis', upgrade)).ok, false);
  }
});

test('requires the published EXE as the source for a direct preservation trial', () => {
  for (const changes of [
    { sourceAcquisition: 'microsoft-store' },
    { sourceCatalogSha256: hex },
    { sourcePackageSha256: undefined },
    { sourcePackageSha256: 'f'.repeat(64) },
  ]) {
    assert.equal(dataPreservationVerdict(input(changes)).ok, false);
  }

  for (const digest of ['not-an-archive-digest', candidatePackages.nsis]) {
    const trial = input({ sourcePackageSha256: digest });
    const report = JSON.parse(trial.reportText);
    report.channelBaselines.nsis.sha256 = digest;
    assert.equal(
      dataPreservationVerdict({
        ...trial,
        reportText: JSON.stringify(report),
        published: { ...published, installers: { ...published.installers, [previous]: digest } },
      }).ok,
      false,
    );
  }
});

test('rejects different candidate bytes in one historical NSIS trial', () => {
  const different = input({ candidatePackageSha256: 'e'.repeat(64) }, 'nsis-2.1.0');
  const verdict = dataPreservationVerdict(different);
  assert.equal(verdict.ok, false);
  assert.match(verdict.detail, /nsis-2\.1\.0/);
});

test('each direct preservation and fault-recovery check remains mandatory', () => {
  const { checks } = evidence();
  for (const key of Object.keys(checks)) {
    const result = dataPreservationVerdict(input({ checks: { ...checks, [key]: false } }));
    assert.equal(result.ok, false, key);
    assert.match(result.detail, /nsis/);
  }
});

test('rejects simulated passes, broken restores and mismatched upgrades', () => {
  for (const change of [
    { method: 'simulated' },
    { checks: {} },
    { comparisons: {} },
    { channel: 'msix' },
    { sourceVersion: '1.0.0' },
    { sourcePackageSha256: 'f'.repeat(64) },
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
