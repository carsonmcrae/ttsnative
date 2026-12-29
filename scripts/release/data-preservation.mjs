// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Block the direct release unless installed NSIS upgrades preserved a fixture library.
 * Scope: Candidate provenance, actual installation attestations and hash-bound, per-category evidence.
 * Does NOT belong: Running installers on someone's computer or generating acceptance results.
 */
import { createHash } from 'node:crypto';
import { fileAt } from '../lib/git.mjs';
import { compareVersions } from '../lib/semver.mjs';
import { certifiedArtifacts } from './artifact-certification.mjs';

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
  'editHistoryAndCommentsRestored',
  'importedMediaRestored',
  'portableRestoreVerified',
];
const faultChecks = [
  'migrationInterruptionRecovered',
  'failedLaunchRecovered',
  'insufficientSpaceHandled',
  'installerRollbackVerified',
];
const sha256 = /^[0-9a-f]{64}$/;
const releasedSchemas = new Map([
  ['2.0.0', 1],
  ['2.1.0', 16],
  ['2.2.0', 17],
  ['2.3.0', 17],
  ['2.4.0', 20],
  ['2.5.0', 25],
  ['2.6.0', 28],
  ['2.6.1', 28],
  ['2.7.0', 28],
  ['2.8.0', 28],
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

/** Read future baselines from the original release tag, bound to the actual GitHub installer.
 * @param {string} previous @param {string|undefined} digest @param {typeof fileAt} read
 * @returns {number|undefined}
 */
function sourceSchema(previous, digest, read) {
  const historical = releasedSchemas.get(previous);
  if (historical) return historical;
  const text = read(
    'refs/tags/v' + previous,
    'docs/readiness/' + previous + '/data-preservation.json',
  );
  const report = JSON.parse(text ?? 'null');
  if (
    !digest ||
    report?.format !== 3 ||
    report.candidatePackages?.nsis !== digest ||
    !Number.isSafeInteger(report.targetSchema) ||
    report.targetSchema < 21
  )
    return undefined;
  return report.targetSchema;
}

/** @param {unknown} value @param {number|undefined} source @param {number} target */
function migrationPath(value, source, target) {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.at(-1) === target &&
    value[0] === source &&
    value.every((v, i) => Number.isSafeInteger(v) && v > 0 && (i === 0 || v === value[i - 1] + 1))
  );
}

/**
 * @typedef {{version: string, previous: string | null, published:import('./published-windows.mjs').PublishedDirectPackages|null, reportText: string | null,
 * candidateMatches: (commit: string) => boolean, readEvidence: (name: string) => Buffer | null,
 * readPublished?: typeof fileAt, fullTrialReason?: (previous:string, version:string, candidate:string) => string|null}} GateInput
 */

/** @param {Record<string,unknown>} result @param {{version:string,previous:string,commit:string,candidateDigest:string}} run */
function sameBuild(result, run) {
  return (
    result.sourceVersion === run.previous &&
    result.destinationVersion === run.version &&
    result.candidateCommit === run.commit &&
    result.channel === 'nsis' &&
    typeof result.fixture === 'string' &&
    result.fixture.trim().length > 0 &&
    result.candidatePackageSha256 === run.candidateDigest
  );
}

/** @param {Record<string,unknown>} result @param {string} digest */
function officialSource(result, digest) {
  return (
    sha256.test(digest) &&
    digest !== result.candidatePackageSha256 &&
    result.sourcePackageSha256 === digest &&
    result.sourceAcquisition !== 'microsoft-store' &&
    result.sourceCatalogSha256 === undefined
  );
}

/** @param {unknown} map @param {import('./published-windows.mjs').PublishedDirectPackages} published @param {string} previous */
function baselinesMatch(map, published, previous) {
  return (
    record(map) &&
    record(map.nsis) &&
    published.latestDirect === previous &&
    map.nsis.sourceVersion === previous &&
    map.nsis.sha256 === published.installers[previous]
  );
}

/**
 * @param {unknown} entry
 * @param {{version:string, previous:string, commit:string, target:number, source:number|undefined, sourceDigest:string, candidateDigest:string, focused:boolean}} run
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
    officialSource(result, run.sourceDigest) &&
    migrationPath(result.migrationPath, run.source, run.target) &&
    hashesMatch(result) &&
    record(outcomes) &&
    checks.every((check) => outcomes[check] === true) &&
    faultChecks.every((check) => outcomes[check] === true || (run.focused && !(check in outcomes)))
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

/** @param {Record<string,unknown>} report @param {number|undefined} source */
function focusedEvidence(report, source) {
  const { scopeReason, featureCheck, runs } = report;
  return (
    report.targetSchema === source &&
    typeof scopeReason === 'string' &&
    scopeReason.trim().length > 0 &&
    typeof featureCheck === 'string' &&
    featureCheck.trim().length > 0 &&
    record(runs) &&
    Object.keys(runs).length === 1
  );
}

/** @param {Record<string,unknown> & {candidateCommit:string,targetSchema:number}} report
 * @param {string} previous @param {string} version @param {number|undefined} source @param {GateInput['fullTrialReason']} fullTrialReason
 */
function scopeFailure(report, previous, version, source, fullTrialReason) {
  if (report.trialScope === undefined || report.trialScope === 'full') return null;
  if (report.trialScope !== 'focused') return 'Unknown Windows trial scope.';
  const reason = fullTrialReason?.(previous, version, report.candidateCommit);
  if (reason !== null || !focusedEvidence(report, source))
    return (
      reason ??
      'Focused trials need a verified diff, unchanged schema, scope reason, feature check and one latest upgrade.'
    );
  return null;
}

/** @param {{version:string,previous:string,commit:string,target:number,baseline:number|undefined,runs:unknown,focused:boolean,candidateDigest:string,
 * published:NonNullable<GateInput['published']>,readEvidence:GateInput['readEvidence']}} trial */
function installedTrials({
  version,
  previous,
  commit,
  target,
  baseline,
  runs,
  focused,
  candidateDigest,
  published,
  readEvidence,
}) {
  const item = 'Data Preservation & Recovery';
  const paths = /** @type {const} */ ([
    ['nsis', previous],
    ['nsis-2.1.0', '2.1.0'],
    ['nsis-2.2.0', '2.2.0'],
  ]);
  const required = focused ? paths.slice(0, 1) : paths;
  const missing = required
    .filter(
      ([key, source]) =>
        !record(runs) ||
        !verified(
          runs[key],
          {
            version,
            previous: source,
            source: key === 'nsis' ? baseline : releasedSchemas.get(source),
            commit,
            target,
            candidateDigest,
            focused,
            sourceDigest: published.installers[source] ?? '',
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
        detail: `Verified ${focused ? 'focused' : 'full'} direct installer trials from ${required.map(([, source]) => source).join(', ')} to ${version}.`,
      };
}
/** @param {GateInput} input */
export function dataPreservationVerdict({
  version,
  previous,
  published,
  reportText,
  candidateMatches,
  readEvidence,
  readPublished = fileAt,
  fullTrialReason,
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
    const candidateDigest = record(report.candidatePackages) ? report.candidatePackages.nsis : null;
    if (typeof candidateDigest !== 'string' || !sha256.test(candidateDigest)) {
      return {
        item,
        ok: false,
        detail: 'Record the candidate NSIS digest.',
      };
    }
    const map = report.channelBaselines;
    if (
      !published ||
      !baselinesMatch(map, published, previous) ||
      compareVersions(previous, version) >= 0
    ) {
      return {
        item,
        ok: false,
        detail: 'The direct baseline must match the currently published GitHub installer.',
      };
    }
    if (!certifiedArtifacts(report, version)) {
      return {
        item,
        ok: false,
        detail: 'Missing or mismatched Windows artifact certification.',
      };
    }
    const baseline = sourceSchema(previous, published.installers[previous], readPublished);
    const problem = scopeFailure(report, previous, version, baseline, fullTrialReason);
    if (problem) return { item, ok: false, detail: problem };
    return installedTrials({
      version,
      previous,
      commit,
      target,
      baseline,
      runs,
      focused: report.trialScope === 'focused',
      candidateDigest,
      published,
      readEvidence,
    });
  } catch {
    return {
      item,
      ok: false,
      detail: 'Unable to verify the data preservation report or its evidence files.',
    };
  }
}
