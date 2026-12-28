// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the advisory audit's platform handling and OSV lookup contract.
 * Scope: The Play classpaths, both locked Python projects and the independent Designer manifest.
 * Does NOT belong: Internet access or installing a worker runtime.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cudaInventory,
  designerInventory,
  optionalCoverage,
  optionalInventory,
  pythonInventory,
  pythonPackage,
} from './lib/advisory-inventory.mjs';
import {
  blocksRelease,
  queryInventory,
  readNpmReport,
  verifyNpmManifest,
} from './audit-advisories.mjs';
import { unresolvedAdvisories, verifyPillowBackport } from './lib/pillow-backport.mjs';
import { auditMobile } from './mobile/security.mjs';

const designerTorch = [
  'torch',
  '2.13.0+cu126',
  'torch-2.13.0+cu126-cp311-cp311-win_amd64.whl',
  'https://download.pytorch.org/whl/torch-2.13.0%2Bcu126-cp311-cp311-win_amd64.whl',
  100,
  'a'.repeat(64),
];

test('audits the Windows Whisper binary by commit and the native build by release tag', () => {
  const { packages } = optionalInventory();
  const dictation = packages.filter((entry) => entry.name === 'whisper.cpp');
  assert.deepEqual(
    dictation.map(({ version, query }) => ({ version, query })),
    [
      { version: 'b5907', query: { commit: '5eaee0cc9024eb9e9a99469199920c8b7f5cb9ec' } },
      {
        version: 'v1.9.6',
        query: {
          package: { ecosystem: 'GIT', name: 'https://github.com/ggml-org/whisper.cpp.git' },
          version: 'v1.9.6',
        },
      },
    ],
  );
});

test('includes platform-specific Python variants without evaluating markers on the runner', () => {
  const marker = "sys_platform == 'win32'";
  const bom = {
    components: [
      {
        name: 'Wheel_Name',
        version: '1.2.3',
        properties: [{ name: 'uv:package:marker', value: marker }],
      },
      {
        name: 'wheel-name',
        version: '1.2.4',
        properties: [{ name: 'uv:package:marker', value: "sys_platform == 'darwin'" }],
      },
    ],
  };
  const inventory = pythonInventory(bom, 'Server Python');
  assert.equal(inventory[0]?.marker, marker);
  assert.deepEqual(
    inventory.map((row) => row.query),
    [
      { package: { ecosystem: 'PyPI', name: 'wheel-name' }, version: '1.2.3' },
      { package: { ecosystem: 'PyPI', name: 'wheel-name' }, version: '1.2.4' },
    ],
  );
  assert.ok(inventory.every((row) => row.gated));
  assert.throws(() => pythonInventory({ components: [] }, 'Server Python'), /contains no package/);
  assert.throws(
    () => pythonInventory({ components: [{ name: 'test' }] }, 'Server Python'),
    /exact version/,
  );
});

test('recognises only the exact Pillow wheel hashes and the repaired advisory', () => {
  const file = 'pillow-13.0.0+ttsnative.1-cp311-cp311-win_amd64.whl';
  const sha256 = 'a'.repeat(64);
  const manifest = {
    distributionCommit: 'b'.repeat(40),
    sourceCommit: '293218ad059d994baf1777d882911bed6a49704a',
    patchCommit: 'f1d7ae17507a9131ee5f7599dd045a6ef4d40e08',
    wheels: [{ file, sha256 }],
  };
  const pin = {
    type: 'distribution',
    url: `https://raw.githubusercontent.com/carsonmcrae/ttsnative/${manifest.distributionCommit}/vendor/pillow/${encodeURIComponent(file)}`,
    hashes: [{ alg: 'SHA-256', content: sha256 }],
  };
  const verifiedBackport = verifyPillowBackport([pin], manifest);
  const advisories = ['GHSA-rr9w-vmjp-9cg9', 'OTHER-ADVISORY'];
  assert.deepEqual(unresolvedAdvisories({ advisories, verifiedBackport }), ['OTHER-ADVISORY']);
  assert.deepEqual(unresolvedAdvisories({ advisories }), advisories);
  assert.throws(() => verifyPillowBackport([], manifest), /every pinned wheel/);
  assert.throws(() => verifyPillowBackport([pin, pin], manifest), /artifact pin/);
  assert.throws(
    () =>
      verifyPillowBackport(
        [{ ...pin, url: pin.url.replace(manifest.distributionCommit, 'main') }],
        manifest,
      ),
    /artifact pin/,
  );
  assert.throws(() => verifyPillowBackport([{ ...pin, hashes: [] }], manifest), /artifact pin/);
  assert.throws(
    () => verifyPillowBackport([pin], { ...manifest, patchCommit: manifest.sourceCommit }),
    /provenance/,
  );
});

test('block a Play release on a transitive advisory or missing gated result', async () => {
  const inventory = auditMobile();
  const affected = 'androidx.core:core';
  const results = await queryInventory(inventory, async (queries) => ({
    results: queries.map((query) =>
      'package' in query && query.package.name === affected
        ? { vulns: [{ id: 'TEST-ADVISORY' }] }
        : {},
    ),
  }));
  assert.deepEqual(
    new Set(results.filter(blocksRelease).map((item) => item.name)),
    new Set([affected]),
  );
  const [entry] = inventory;
  assert.ok(entry);
  assert.ok(blocksRelease({ ...entry, advisories: null }));
  assert.equal(blocksRelease({ ...entry, gated: false, advisories: ['REPORT-ONLY'] }), false);
});

test('deduplicates OSV lookups and retains exact local wheels and advisory-only Designer scope', async () => {
  const inventory = [
    pythonPackage('torch', '2.13.0+cpu', 'CPU', true),
    pythonPackage('torch', '2.13.0+cu126', 'CUDA', true),
    ...designerInventory([designerTorch]),
  ];
  let calls = 0;
  const report = await queryInventory(inventory, async (queries) => {
    calls++;
    assert.deepEqual(queries, [
      { package: { ecosystem: 'PyPI', name: 'torch' }, version: '2.13.0' },
    ]);
    return { results: [{ vulns: [{ id: 'TEST-1' }] }] };
  });
  assert.equal(calls, 1);
  assert.deepEqual(
    report.map(({ version, gated, advisories }) => [version, gated, advisories]),
    [
      ['2.13.0+cpu', true, ['TEST-1']],
      ['2.13.0+cu126', true, ['TEST-1']],
      ['2.13.0+cu126', false, ['TEST-1']],
    ],
  );
  assert.throws(() => designerInventory([['torch']]), /incomplete artifact pin/);
  assert.throws(
    () => designerInventory([['torch', '2.11.0+cu126', ...designerTorch.slice(2)]]),
    /does not match its artifact/,
  );
  assert.throws(() => designerInventory([designerTorch, designerTorch]), /duplicate artifact pin/);
});

test('paginates only the unfinished OSV result and treats incomplete data as failure', async () => {
  const inventory = [
    pythonPackage('one', '1', 'Server Python', true),
    pythonPackage('two', '2', 'Server Python', true),
  ];
  let calls = 0;
  const report = await queryInventory(inventory, async (queries) => {
    calls++;
    if (calls === 1) {
      assert.equal(queries.length, 2);
      return { results: [{ vulns: [{ id: 'TEST-A' }], next_page_token: 'next' }, {}] };
    }
    assert.deepEqual(queries, [{ ...inventory[0]?.query, page_token: 'next' }]);
    return { results: [{ vulns: [{ id: 'TEST-B' }, { id: 'TEST-A' }] }] };
  });
  assert.deepEqual(
    report.map(({ advisories }) => advisories),
    [['TEST-A', 'TEST-B'], []],
  );
  await assert.rejects(
    queryInventory(inventory, async () => ({ results: [{}] })),
    /incomplete advisory batch/,
  );
  await assert.rejects(
    queryInventory(inventory, async () => ({ results: [null, {}] })),
    /invalid package result/,
  );
  await assert.rejects(
    queryInventory(inventory, async () => ({ results: [{ error: 'unavailable' }, {}] })),
    /invalid package result/,
  );
  await assert.rejects(
    queryInventory(inventory, async () => {
      throw new Error('simulated feed outage');
    }),
    /simulated feed outage/,
  );
});

test('rejects absent or inconsistent npm findings even when the scanner exits zero', () => {
  const counts = { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 };
  const metadata = { dependencies: { total: 1 }, vulnerabilities: counts };
  const report = { auditReportVersion: 2, metadata };
  assert.throws(() => readNpmReport(JSON.stringify(report), 0, false), /complete advisory report/);
  assert.throws(
    () =>
      readNpmReport(
        JSON.stringify({
          ...report,
          vulnerabilities: {},
          metadata: { ...metadata, vulnerabilities: { ...counts, high: 1, total: 1 } },
        }),
        0,
        false,
      ),
    /complete advisory report/,
  );
  assert.doesNotThrow(() =>
    readNpmReport(JSON.stringify({ ...report, vulnerabilities: {} }), 0, false),
  );
});

test('rejects stale npm workspace ranges even when the old locked version would satisfy them', () => {
  const current = { dependencies: { example: '^1.0.0' } };
  assert.doesNotThrow(() => verifyNpmManifest(current, current, 'apps/example'));
  assert.throws(
    () =>
      verifyNpmManifest(current, { dependencies: { example: '>=1.0.0 <2.0.0' } }, 'apps/example'),
    /lock is stale for apps\/example \(dependencies\)/,
  );
});

test('audits separate CUDA wheels and rejects unrecognized runtime artifacts', () => {
  const pins = 'files=(ArtifactFile("onnxruntime_gpu-1.32.0-cp312-cp312-win_amd64.whl", url))';
  const inventory = cudaInventory(pins);
  assert.deepEqual(
    inventory.map((entry) => [entry.query, entry.gated]),
    [[{ package: { ecosystem: 'PyPI', name: 'onnxruntime-gpu' }, version: '1.32.0' }, false]],
  );
  assert.throws(() => cudaInventory('files=(ArtifactFile(filename, url))'), /cannot enumerate/i);
  assert.throws(() => cudaInventory('files=(ArtifactFile("runtime.zip", url))'), /pinned Kokoro/);
});

test('requires coverage for new engine registrations and optional setup selections', () => {
  const setup = '_COMPONENTS = ("piper", "local-assistant")';
  const engines = 'factory = engine_factory or (lambda s, m: [\n KokoroEngine(m, s),\n ])';
  assert.match(optionalCoverage(setup, engines).setupCoverage.piper, /Server Python/);
  assert.throws(() => optionalCoverage('_COMPONENTS = ("new-pack",)', engines), /new-pack/);
  assert.throws(
    () => optionalCoverage(setup, engines.replace('KokoroEngine', 'NewEngine')),
    /NewEngine/,
  );
});
