// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify promotion fails closed on uncertified Windows artifact identities.
 * Scope: Source/run provenance, the original Partner Center upload and exact bytes.
 * Does NOT belong: Real installer, Store or publish operations.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  RELEASE_GITHUB_CLI,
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
const repo = 'carsonmcrae/ttsnative';

function fixture() {
  return {
    format: 3,
    candidateCommit: 'c'.repeat(40),
    candidatePackages: { nsis: hashes.nsis },
    artifactCertification: {
      runId: 123,
      runAttempt: 2,
      tag: 'v2.5.0-candidate.3',
      files: { ...hashes },
    },
  };
}

test('pins the direct installer and unsigned Store upload before Microsoft certification', () => {
  const report = fixture();
  const certification = certifiedArtifacts(report, version);
  assert.ok(certification);
  assert.deepEqual(certification.files, hashes);
  for (const tag of ['v2.5.0', 'v2.4.0-candidate.1', 'v2.5.0-candidate.latest']) {
    const artifactCertification = { ...report.artifactCertification, tag };
    assert.equal(certifiedArtifacts({ ...report, artifactCertification }, version), null);
  }
  for (const fileChanges of [
    { storeSubmission: undefined },
    { storeSubmission: hashes.nsis },
    { nsis: sha('other direct installer') },
    { updaterSignature: 'invalid' },
  ]) {
    const artifactCertification = {
      ...report.artifactCertification,
      files: { ...hashes, ...fileChanges },
    };
    assert.equal(certifiedArtifacts({ ...report, artifactCertification }, version), null);
  }
});

test(
  'runs the system-installed GitHub CLI without a PATH lookup',
  {
    skip:
      !existsSync(RELEASE_GITHUB_CLI) &&
      !(process.env.GITHUB_ACTIONS === 'true' && process.platform === 'linux'),
  },
  () => {
    assert.ok(path.isAbsolute(RELEASE_GITHUB_CLI));
    const clientVersion = execFileSync(RELEASE_GITHUB_CLI, ['--version'], {
      encoding: 'utf8',
      env: { ...process.env, PATH: '' },
    });
    assert.match(clientVersion, /^gh version /);
  },
);

test('requires the same completed run, attempt, workflow, repository, branch and immutable source', () => {
  const cert = certifiedArtifacts(fixture(), version);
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
  const cert = certifiedArtifacts(fixture(), version);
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
