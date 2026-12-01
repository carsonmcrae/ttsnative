// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify promotion fails closed on uncertified Windows artifact identities.
 * Scope: Source/run provenance, Microsoft signing equivalence, pinned assets and exact bytes.
 * Does NOT belong: Real installer, Store or publish operations.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  approvedCandidateRun,
  certifiedArtifacts,
  verifyArtifacts,
  windowsFiles,
} from './artifact-certification.mjs';

const version = '2.5.0';
const files = windowsFiles(version);
/** @param {string|Buffer} value */
const sha = (value) => createHash('sha256').update(value).digest('hex');
const hashes = Object.fromEntries(Object.entries(files).map(([key, name]) => [key, sha(name)]));
const signed = sha('granted by Microsoft Store');
const repo = 'carsonmcrae/ttsnative';
const stamp = {
  blockMapSha256: sha('map'),
  blockCoverageSha256: sha('blocks'),
  manifestSha256: sha('manifest'),
  contentTypesSha256: sha('content types'),
  payloadSha256: sha('executable and all payload'),
  packageName: 'CarsonMcRae.TTSNative',
  version: '2.5.0.0',
};
const installedContents = {
  blockMapSha256: stamp.blockMapSha256,
  manifestSha256: stamp.manifestSha256,
  payloadSha256: stamp.payloadSha256,
  signatureFootprintSha256: sha('Store signing footprints'),
};

/** @param {Record<string,unknown>} [changed] */
function fixture(changed = {}) {
  const receipt = Buffer.from(
    JSON.stringify({
      method: 'windows-signtool',
      upload: { ...stamp, sha256: hashes.storeSubmission },
      qualification: {
        ...stamp,
        sha256: signed,
        installedFullName: 'CarsonMcRae.TTSNative_2.5.0.0_x64__ecs8pz4eqe1py',
        signatureKind: 'Store',
        signatureFootprintSha256: installedContents.signatureFootprintSha256,
        installedContents,
        ...changed,
      },
    }),
  );
  return {
    report: {
      format: 3,
      candidateCommit: 'c'.repeat(40),
      candidatePackages: { nsis: hashes.nsis, msix: signed },
      channelBaselines: { msix: { fullName: 'CarsonMcRae.TTSNative_2.3.0.0_x64__ecs8pz4eqe1py' } },
      artifactCertification: {
        runId: 123,
        runAttempt: 2,
        tag: 'v2.5.0-candidate.3',
        files: { ...hashes },
        storeReceiptSha256: sha(receipt),
      },
    },
    /** @param {string} name */
    read: (name) => (name === 'store-signing.json' ? receipt : null),
  };
}

test('requires a separately signed installed Store package with identical application content', () => {
  const { report, read } = fixture();
  assert.ok(certifiedArtifacts(report, version, read));
  const blockMapSha256 = sha('same blocks in a different container');
  const recompressed = fixture({
    blockMapSha256,
    installedContents: { ...installedContents, blockMapSha256 },
  });
  assert.ok(certifiedArtifacts(recompressed.report, version, recompressed.read));
  assert.equal(
    certifiedArtifacts(report, version, () => null),
    null,
  );
  assert.equal(
    certifiedArtifacts(report, version, () => Buffer.from('{}')),
    null,
  );
  const other = {
    ...report,
    candidatePackages: { ...report.candidatePackages, msix: hashes.storeSubmission },
  };
  assert.equal(certifiedArtifacts(other, version, read), null);
  for (const tag of ['v2.5.0', 'v2.4.0-candidate.1', 'v2.5.0-candidate.latest']) {
    const artifactCertification = { ...report.artifactCertification, tag };
    assert.equal(certifiedArtifacts({ ...report, artifactCertification }, version, read), null);
  }
  for (const changed of [
    { signatureKind: 'Developer' },
    { installedFullName: 'Alternative_2.5.0.0_x64__ecs8pz4eqe1py' },
    { version: '2.4.0.0' },
    { manifestSha256: sha('different manifest') },
    { blockCoverageSha256: sha('different blocks') },
    { contentTypesSha256: sha('different types') },
    { payloadSha256: sha('different executable') },
    { sha256: sha('different signed bytes') },
    { signatureFootprintSha256: null },
    { installedContents: null },
    ...Object.keys(installedContents).map((key) => ({
      installedContents: { ...installedContents, [key]: sha(`unmatched installed ${key}`) },
    })),
  ]) {
    const { report: details, read: evidence } = fixture(changed);
    assert.equal(certifiedArtifacts(details, version, evidence), null);
  }
});

test('requires the same completed run, attempt, workflow, repository, branch and immutable source', () => {
  const { report, read } = fixture();
  const cert = certifiedArtifacts(report, version, read);
  assert.ok(cert);
  const run = {
    id: 123,
    run_attempt: 2,
    head_sha: cert.commit,
    event: 'workflow_dispatch',
    path: '.github/workflows/release.yml',
    head_branch: cert.tag,
    status: 'completed',
    conclusion: 'success',
    repository: { full_name: repo },
    head_repository: { full_name: repo },
  };
  assert.equal(approvedCandidateRun(run, cert, repo), true);
  assert.equal(approvedCandidateRun({ ...run, head_branch: null }, cert, repo), true);
  for (const mismatch of [
    { id: 321 },
    { run_attempt: 1 },
    { head_sha: 'a'.repeat(40) },
    { event: 'push' },
    { path: '.github/workflows/desktop.yml' },
    { head_branch: 'another' },
    { status: 'in_progress' },
    { conclusion: 'failure' },
    { repository: null },
    { head_repository: { full_name: 'someone/ttsnative' } },
  ]) {
    assert.equal(approvedCandidateRun({ ...run, ...mismatch }, cert, repo), false);
  }
});

test('refuses to forward missing, unexpected or altered Windows artifacts', async (t) => {
  const folder = await mkdtemp(path.join(tmpdir(), 'ttsnative-artifact-certification-'));
  t.after(() => rm(folder, { recursive: true }));
  const { report, read } = fixture();
  const cert = certifiedArtifacts(report, version, read);
  assert.ok(cert);
  await assert.rejects(verifyArtifacts(cert, version, folder), { code: 'ENOENT' });
  for (const name of Object.values(files)) await writeFile(path.join(folder, name), name);
  await writeFile(path.join(folder, 'unapproved.json'), 'unexpected');
  await assert.rejects(verifyArtifacts(cert, version, folder), /Unexpected file/);
  await rm(path.join(folder, 'unapproved.json'));
  await writeFile(path.join(folder, files.storeSubmission), 'different MSIX');
  await assert.rejects(
    verifyArtifacts(cert, version, folder),
    /certified SHA-256 does not match .*\.msix/,
  );
  await writeFile(path.join(folder, files.storeSubmission), files.storeSubmission);
  await assert.rejects(verifyArtifacts(cert, version, folder), /signature is malformed/);
});
