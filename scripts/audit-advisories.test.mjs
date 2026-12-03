// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the advisory audit's platform handling and OSV lookup contract.
 * Scope: Small fixtures for both locked Python projects and the independent Designer manifest.
 * Does NOT belong: Internet access or installing a worker runtime.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cudaInventory,
  designerInventory,
  optionalCoverage,
  pythonInventory,
  pythonPackage,
} from './lib/advisory-inventory.mjs';
import { queryInventory } from './audit-advisories.mjs';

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

test('deduplicates OSV lookups and retains exact local wheels and advisory-only Designer scope', async () => {
  const inventory = [
    pythonPackage('torch', '2.13.0+cpu', 'CPU', true),
    pythonPackage('torch', '2.13.0+cu126', 'CUDA', true),
    ...designerInventory([['torch', '2.13.0+cu126']]),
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
  assert.throws(() => designerInventory([['torch']]), /exact pinned version/);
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
