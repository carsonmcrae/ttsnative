// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Block release unless the installed NSIS and MSIX update paths preserved a fixture library.
 * Scope: Candidate provenance, actual installation attestations and hash-bound, per-category evidence.
 * Does NOT belong: Running installers on someone's computer or generating acceptance results.
 */
import { createHash } from 'node:crypto';
import { compareVersions } from '../lib/semver.mjs';
import { certifiedArtifacts } from './artifact-certification.mjs';
import { storeCatalogUrl } from './published-windows.mjs';

const categories = [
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
const checks = [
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
const sha256 = /^[0-9a-f]{64}$/;
const releasedSchemas = new Map([
  ['2.0.0', 1],
  ['2.1.0', 16],
  ['2.2.0', 17],
  ['2.3.0', 17],
  ['2.4.0', 20],
]);
const sha1 = /^[0-9a-f]{40}$/;

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function record(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** @param {Record<string, unknown>} evidence */
function hashesMatch(evidence) {
  const entries = evidence.comparisons;
  if (!record(entries)) return false;
  return categories.every((category) => {
    const row = entries[category];
    return (
      record(row) &&
      typeof row.before === 'string' &&
      sha256.test(row.before) &&
      row.before === row.after &&
      row.before === row.restored &&
      row.usable === true
    );
  });
}

/** @param {unknown} value @param {string|null} previous @param {number} target */
function migrationPath(value, previous, target) {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.at(-1) === target &&
    value[0] === releasedSchemas.get(previous ?? '') &&
    value.every((v, i) => Number.isSafeInteger(v) && v > 0 && (i === 0 || v === value[i - 1] + 1))
  );
}

/**
 * @typedef {{version: string, previous: string | null, published:import('./published-windows.mjs').PublishedPackages|null, reportText: string | null,
 * candidateMatches: (commit: string) => boolean, readEvidence: (name: string) => Buffer | null}} GateInput
 */

/** @param {Record<string,unknown>} result @param {{version:string,previous:string|null,commit:string,channel:string,candidateDigest:unknown}} run */
function sameBuild(result, run) {
  return (
    result.sourceVersion === run.previous &&
    result.destinationVersion === run.version &&
    result.candidateCommit === run.commit &&
    result.channel === run.channel &&
    typeof result.fixture === 'string' &&
    result.fixture.trim().length > 0 &&
    typeof result.candidatePackageSha256 === 'string' &&
    sha256.test(result.candidatePackageSha256) &&
    result.candidatePackageSha256 === run.candidateDigest
  );
}

/** @param {Record<string,unknown>} result @param {{channel:string, sourceDigest:string, fullName?:string}} run */
function officialSource(result, run) {
  const digest = run.sourceDigest;
  if (!sha256.test(digest) || digest === result.candidatePackageSha256) return false;
  const archiveMatches = result.sourcePackageSha256 === digest;
  const catalogMatches = result.sourceCatalogSha256 === digest;
  if (result.sourcePackageSha256 !== undefined && !archiveMatches) return false;
  if (result.sourceCatalogSha256 !== undefined && !catalogMatches) return false;

  const fromStore = result.sourceAcquisition === 'microsoft-store';
  if (run.channel !== 'msix') return archiveMatches && !fromStore;
  return (
    result.sourcePackageFullName === run.fullName &&
    result.sourceSignatureKind === 'Store' &&
    (fromStore ? catalogMatches : archiveMatches)
  );
}

/** @param {unknown} map @param {import('./published-windows.mjs').PublishedPackages} published @param {string} previous */
function baselinesMatch(map, published, previous) {
  return (
    record(map) &&
    record(map.msix) &&
    record(map.nsis) &&
    published.latestDirect === previous &&
    map.nsis.sourceVersion === previous &&
    map.nsis.sha256 === published.installers[previous] &&
    map.msix.catalogUrl === storeCatalogUrl &&
    map.msix.sourceVersion === published.store.version &&
    map.msix.fullName === published.store.fullName &&
    map.msix.sha256 === published.store.sha256
  );
}

/**
 * @param {unknown} entry
 * @param {{version:string, previous:string|null, commit:string, channel:string, target:number, sourceDigest:string, candidateDigest:unknown, fullName?:string}} run
 * @param {GateInput['readEvidence']} readEvidence
 */
function verified(entry, run, readEvidence) {
  if (
    !record(entry) ||
    typeof entry.file !== 'string' ||
    !/^preservation-[a-z0-9-]+\.json$/.test(entry.file)
  )
    return false;
  const bytes = readEvidence(entry.file);
  if (!bytes || createHash('sha256').update(bytes).digest('hex') !== entry.sha256) return false;
  const result = JSON.parse(bytes.toString('utf8'));
  if (!record(result) || result.method !== 'installed-upgrade' || result.result !== 'passed')
    return false;
  const outcomes = result.checks;
  return (
    sameBuild(result, run) &&
    officialSource(result, run) &&
    migrationPath(result.migrationPath, run.previous, run.target) &&
    hashesMatch(result) &&
    record(outcomes) &&
    checks.every((check) => outcomes[check] === true)
  );
}

/** @param {string} source @param {string} previous @param {string} target */
function eligibleVersions(source, previous, target) {
  return (
    compareVersions(source, '2.3.0') >= 0 &&
    compareVersions(source, target) < 0 &&
    compareVersions(previous, target) < 0
  );
}

/** @param {Record<string, unknown>} report @param {GateInput['candidateMatches']} candidateMatches
 * @returns {report is Record<string, unknown> & {candidateCommit:string,targetSchema:number}}
 */
function candidateBound(report, candidateMatches) {
  return (
    report.format === 3 &&
    typeof report.candidateCommit === 'string' &&
    sha1.test(report.candidateCommit) &&
    candidateMatches(report.candidateCommit) &&
    typeof report.targetSchema === 'number' &&
    Number.isSafeInteger(report.targetSchema) &&
    report.targetSchema >= 21
  );
}

/** @param {GateInput} input */
export function dataPreservationVerdict({
  version,
  previous,
  published,
  reportText,
  candidateMatches,
  readEvidence,
}) {
  const item = 'Data Preservation & Recovery';
  try {
    const report = JSON.parse(reportText ?? 'null');
    if (!record(report) || !previous || !candidateBound(report, candidateMatches)) {
      return {
        item,
        ok: false,
        detail: 'Missing or stale data preservation evidence for this candidate.',
      };
    }
    const { candidateCommit: commit, targetSchema: target, runs } = report;
    const packages = report.candidatePackages;
    if (!record(packages) || packages.nsis === packages.msix) {
      return {
        item,
        ok: false,
        detail: 'Record the distinct NSIS and MSIX candidate package digests.',
      };
    }
    const map = report.channelBaselines;
    if (
      !published ||
      !baselinesMatch(map, published, previous) ||
      !eligibleVersions(published.store.version, previous, version)
    ) {
      return {
        item,
        ok: false,
        detail:
          'The channel baselines must match the currently published GitHub installer and US Microsoft Store package.',
      };
    }
    if (!certifiedArtifacts(report, version, readEvidence)) {
      return {
        item,
        ok: false,
        detail: 'Missing or mismatched Windows artifact and Store signing certification.',
      };
    }
    const paths = [
      ['nsis', previous, 'nsis'],
      ['msix', published.store.version, 'msix'],
      ['nsis-2.1.0', '2.1.0', 'nsis'],
      ['nsis-2.2.0', '2.2.0', 'nsis'],
    ];
    const missing = paths
      .filter(
        ([key, source, channel]) =>
          !key ||
          !source ||
          !channel ||
          !record(runs) ||
          !verified(
            runs[key],
            {
              version,
              previous: source,
              commit,
              channel,
              target,
              candidateDigest: packages[channel],
              sourceDigest:
                channel === 'msix' ? published.store.sha256 : (published.installers[source] ?? ''),
              fullName: published.store.fullName,
            },
            readEvidence,
          ),
      )
      .map(([key]) => key);
    return missing.length
      ? {
          item,
          ok: false,
          detail: `Missing or invalid installed-upgrade evidence for ${missing.join(', ')}.`,
        }
      : {
          item,
          ok: true,
          detail: `Verified installed NSIS ${previous} and MSIX ${published.store.version} upgrades to ${version}.`,
        };
  } catch {
    return {
      item,
      ok: false,
      detail: 'Unable to verify the data preservation report or its evidence files.',
    };
  }
}
