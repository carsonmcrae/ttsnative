// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Catch missing, added or changed runtime files and Store-specific inventory differences.
 * Scope: Small synthetic staging trees and content maps. Does NOT belong: Building or installing the app.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { windowsFiles } from './artifact-certification.mjs';
import { compareRuntime, inventoryRuntime, verifyReceipts } from './runtime-inventory.mjs';

test('verifies the whole runtime inventory and the explicit Store template omission', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ttsnative-runtime-inventory-'));
  try {
    const template = 'python/Lib/site-packages/docx/templates/default-docx-template/';
    const asset = `${template}[Content_Types].xml`;
    mkdirSync(path.join(dir, template), { recursive: true });
    writeFileSync(path.join(dir, asset), '<Types/>');
    writeFileSync(path.join(dir, 'runtime-manifest.json'), '{}');
    const direct = await inventoryRuntime(dir);
    const store = await inventoryRuntime(dir, true);
    const hash = createHash('sha256').update('{}').digest('hex');
    assert.deepEqual(store, { 'runtime-manifest.json': hash });
    assert.deepEqual(Object.keys(direct), [asset, 'runtime-manifest.json']);
    assert.doesNotThrow(() => compareRuntime(direct, direct));
    assert.throws(() => compareRuntime(direct, store), /Missing or changed.*Content_Types/);
    assert.throws(() => compareRuntime(store, direct), /Unexpected.*Content_Types/);
    assert.throws(
      () => compareRuntime(store, { 'runtime-manifest.json': 'changed' }),
      /Missing or changed.*runtime-manifest/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('refuses runtime receipts detached from the certified Windows bytes or source', (t) => {
  const version = '2.5.0';
  const commit = 'c'.repeat(40);
  const tag = 'v2.5.0-candidate.3';
  const assets = windowsFiles(version);
  const hashes = Object.fromEntries(
    Object.entries(assets).map(([key, asset]) => [
      key,
      createHash('sha256').update(asset).digest('hex'),
    ]),
  );
  const report = {
    format: 3,
    candidateCommit: commit,
    candidatePackages: { nsis: hashes.nsis },
    artifactCertification: { runId: 123, runAttempt: 2, tag, files: hashes },
  };
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ttsnative-runtime-receipt-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const direct = {
    format: 1,
    channel: 'direct',
    version,
    asset: assets.nsis,
    assetSha256: hashes.nsis,
    source: { commit, ref: `refs/tags/${tag}` },
    runtimeFiles: { 'runtime-manifest.json': 'f'.repeat(64) },
  };
  const store = {
    ...direct,
    channel: 'store',
    asset: assets.storeSubmission,
    assetSha256: hashes.storeSubmission,
  };
  writeFileSync(path.join(dir, 'desktop-runtime-direct-inventory.json'), JSON.stringify(direct));
  const storeFile = path.join(dir, 'desktop-runtime-store-inventory.json');
  assert.throws(() => verifyReceipts(version, dir, report), /exactly the direct and Store/);
  writeFileSync(storeFile, JSON.stringify(store));
  assert.doesNotThrow(() => verifyReceipts(version, dir, report));
  for (const mismatch of [
    { assetSha256: hashes.nsis },
    { source: { ...store.source, commit: 'd'.repeat(40) } },
    { source: { ...store.source, ref: 'refs/heads/main' } },
    { runtimeFiles: { 'runtime-manifest.json': 'bad' } },
  ]) {
    writeFileSync(storeFile, JSON.stringify({ ...store, ...mismatch }));
    assert.throws(() => verifyReceipts(version, dir, report), /does not match the certified/);
  }
});
