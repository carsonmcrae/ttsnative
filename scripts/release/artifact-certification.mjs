// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Select and verify the exact Windows packages authorized by installed certification.
 * Scope: A reviewed preservation report, immutable Actions run provenance, artifact digests,
 *   the Tauri updater signature and the Microsoft Store signing equivalence receipt.
 * Does NOT belong: Building, signing or publishing Windows packages.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { repoRoot } from '../lib/paths.mjs';
import { inspectMsix, matchingMsixContents } from './store-artifact.mjs';
import { appPublicKey, checkSignature } from './verify-update-signature.mjs';

const sha256 = /^[a-f0-9]{64}$/;
const safeVersion = /^\d+\.\d+\.\d+$/;
// Ubuntu runners install the official .deb; the Windows CLI uses its standard protected install.
export const RELEASE_GITHUB_CLI =
  process.platform === 'win32' ? String.raw`C:\Program Files\GitHub CLI\gh.exe` : '/usr/bin/gh';

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function record(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** @param {unknown} value @returns {value is string} */
const digest = (value) => typeof value === 'string' && sha256.test(value);

/** @param {unknown} value @returns {value is number} */
const positiveInteger = (value) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

/** @param {string} version */
export function windowsFiles(version) {
  if (!safeVersion.test(version)) throw new Error('Expected a stable release version.');
  return {
    nsis: `TTSNative-Setup-${version}.exe`,
    updaterSignature: `TTSNative-Setup-${version}.exe.sig`,
    updaterManifest: 'latest.json',
    runtimeManifest: 'desktop-runtime-manifest.json',
    desktopSbom: 'sbom-desktop-shell.cdx.json',
    storeSubmission: `TTSNative-${version}.msix`,
  };
}

/** @typedef {Record<keyof ReturnType<typeof windowsFiles>, string>} ArtifactFiles */
/** @typedef {{commit:string,tag:string,runId:number,runAttempt:number,files:ArtifactFiles,storeReceipt:Record<string,unknown>}} Certification */

/** @param {Record<string, unknown>} qualification */
function matchesInstalledStoreContents(qualification) {
  const { installedContents } = qualification;
  return (
    record(installedContents) &&
    ['manifestSha256', 'blockMapSha256', 'payloadSha256', 'signatureFootprintSha256'].every(
      (key) => digest(qualification[key]) && qualification[key] === installedContents[key],
    )
  );
}

/** @param {unknown} receipt @param {string} version @param {string} fullName @param {unknown} uploadSha @param {unknown} signedSha */
function validStoreReceipt(receipt, version, fullName, uploadSha, signedSha) {
  if (
    !digest(uploadSha) ||
    !digest(signedSha) ||
    uploadSha === signedSha ||
    !record(receipt) ||
    receipt.method !== 'windows-signtool'
  )
    return false;
  const [name, , architecture, resource, publisher] = fullName.split('_');
  const { upload, qualification } = receipt;
  return (
    architecture === 'x64' &&
    record(upload) &&
    record(qualification) &&
    upload.sha256 === uploadSha &&
    qualification.sha256 === signedSha &&
    qualification.signatureKind === 'Store' &&
    qualification.installedFullName ===
      `${name}_${version}.0_${architecture}_${resource}_${publisher}` &&
    [upload, qualification].every(
      (row) =>
        row.packageName === name && row.version === `${version}.0` && digest(row.blockMapSha256),
    ) &&
    matchingMsixContents(upload, qualification) &&
    matchesInstalledStoreContents(qualification)
  );
}

/** @param {unknown} value @param {string} version @param {unknown} nsis */
function artifactRun(value, version, nsis) {
  if (!record(value)) return null;
  const { runId, runAttempt, tag, files, storeReceiptSha256 } = value;
  if (
    !positiveInteger(runId) ||
    !positiveInteger(runAttempt) ||
    typeof tag !== 'string' ||
    !tag.startsWith(`v${version}-candidate.`) ||
    !/^[1-9]\d*$/.test(tag.slice(`v${version}-candidate.`.length)) ||
    !record(files) ||
    !Object.keys(windowsFiles(version)).every((key) => digest(files[key])) ||
    files.nsis !== nsis ||
    !digest(storeReceiptSha256)
  )
    return null;
  return {
    runId,
    runAttempt,
    tag,
    files: /** @type {ArtifactFiles} */ (files),
    storeReceiptSha256,
  };
}

/**
 * @param {Record<string, unknown>} report @param {string} version
 * @param {(name: string) => Buffer|null} readEvidence @returns {Certification|null}
 */
export function certifiedArtifacts(report, version, readEvidence) {
  const { candidateCommit, candidatePackages, artifactCertification, channelBaselines } = report;
  if (
    report.format !== 3 ||
    typeof candidateCommit !== 'string' ||
    !/^[a-f0-9]{40}$/.test(candidateCommit) ||
    !record(candidatePackages) ||
    !record(channelBaselines) ||
    !record(channelBaselines.msix) ||
    typeof channelBaselines.msix.fullName !== 'string'
  )
    return null;
  const run = artifactRun(artifactCertification, version, candidatePackages.nsis);
  if (!run) return null;
  const { runId, runAttempt, tag, files, storeReceiptSha256 } = run;
  const bytes = readEvidence('store-signing.json');
  if (!bytes || createHash('sha256').update(bytes).digest('hex') !== storeReceiptSha256)
    return null;
  try {
    const storeReceipt = JSON.parse(bytes.toString('utf8'));
    if (
      !validStoreReceipt(
        storeReceipt,
        version,
        channelBaselines.msix.fullName,
        files.storeSubmission,
        candidatePackages.msix,
      )
    )
      return null;
    return {
      commit: candidateCommit,
      runId,
      runAttempt,
      tag,
      files: /** @type {ArtifactFiles} */ (files),
      storeReceipt,
    };
  } catch {
    return null;
  }
}

/** @param {unknown} run @param {Certification} cert @param {string} repo */
export function approvedCandidateRun(run, cert, repo) {
  return (
    record(run) &&
    run.id === cert.runId &&
    run.run_attempt === cert.runAttempt &&
    run.event === 'workflow_dispatch' &&
    run.path === '.github/workflows/release.yml' &&
    [null, cert.tag].includes(/** @type {string|null} */ (run.head_branch)) &&
    run.head_sha === cert.commit &&
    record(run.repository) &&
    run.repository.full_name === repo &&
    record(run.head_repository) &&
    run.head_repository.full_name === repo &&
    run.status === 'completed' &&
    run.conclusion === 'success'
  );
}

/** @param {string} file */
async function hashFile(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

/** @param {Certification} cert @param {string} version @param {string} dir */
export async function verifyArtifacts(cert, version, dir) {
  const files = windowsFiles(version);
  const expected = new Set(Object.values(files));
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !expected.has(entry.name)) {
      throw new Error(`Unexpected file in the candidate artifacts: ${entry.name}.`);
    }
  }
  /** @param {string} name */
  const location = (name) => path.join(dir, name);
  for (const key of /** @type {Array<keyof ArtifactFiles>} */ (Object.keys(files))) {
    if ((await hashFile(location(files[key]))) !== cert.files[key]) {
      throw new Error(`The certified SHA-256 does not match ${files[key]}.`);
    }
  }
  const signature = readFileSync(location(files.updaterSignature), 'utf8').trim();
  const errors = checkSignature(readFileSync(location(files.nsis)), signature, appPublicKey());
  if (errors.length) throw new Error(errors.join('; '));
  const manifest = JSON.parse(readFileSync(location(files.updaterManifest), 'utf8'));
  const platform = manifest.platforms?.['windows-x86_64'];
  const expectedUrl = `https://github.com/carsonmcrae/ttsnative/releases/download/v${version}/${files.nsis}`;
  if (
    manifest.version !== version ||
    platform?.signature !== signature ||
    platform?.url !== expectedUrl
  )
    throw new Error(
      'The updater manifest does not advertise the certified installer and signature.',
    );
  const submission = inspectMsix(location(files.storeSubmission));
  const upload = /** @type {Record<string, unknown>} */ (cert.storeReceipt.upload);
  if (
    upload.blockMapSha256 !== submission.blockMapSha256 ||
    !matchingMsixContents(upload, submission)
  )
    throw new Error(
      'The Partner Center MSIX contents do not match the signed Store qualification.',
    );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [mode, version = '', dir = ''] = process.argv.slice(2);
  windowsFiles(version);
  const evidence = path.join(repoRoot, 'docs', 'readiness', version);
  const report = JSON.parse(readFileSync(path.join(evidence, 'data-preservation.json'), 'utf8'));
  const certification = certifiedArtifacts(report, version, (name) =>
    readFileSync(path.join(evidence, name)),
  );
  if (!certification) throw new Error('Missing or invalid Windows artifact certification.');
  if (mode === 'plan') {
    const repo = process.env.GITHUB_REPOSITORY ?? 'carsonmcrae/ttsnative';
    const run = JSON.parse(
      execFileSync(
        RELEASE_GITHUB_CLI,
        [
          'api',
          `repos/${repo}/actions/runs/${certification.runId}/attempts/${certification.runAttempt}`,
        ],
        {
          encoding: 'utf8',
        },
      ),
    );
    if (!approvedCandidateRun(run, certification, repo))
      throw new Error('The pinned candidate workflow run is not approved.');
    console.log(
      `run=${certification.runId}\nattempt=${certification.runAttempt}\ncommit=${certification.commit}\ntag=${certification.tag}`,
    );
  } else if (mode === 'verify' && dir) {
    await verifyArtifacts(certification, version, dir);
  } else {
    throw new Error('Use plan <version> or verify <version> <artifact folder>.');
  }
}
