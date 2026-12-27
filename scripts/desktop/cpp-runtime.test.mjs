// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the x64 runtime staged by both Windows packaging channels.
 * Scope: Visual Studio and flat layouts, the OpenMP dependency, versions, signature results, and hashes.
 * Does NOT belong: Testing Windows Authenticode itself or installing a Windows package.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  copyCppRuntime,
  licensedRedistributableFiles,
  redistributableFiles,
  verifyBundledCppRuntime,
} from './cpp-runtime.mjs';

const ATOMIC_WAIT = 'msvcp140_atomic_wait.dll';
const CRT = [
  'msvcp140.dll',
  'msvcp140_1.dll',
  ATOMIC_WAIT,
  'vcruntime140.dll',
  'vcruntime140_1.dll',
];
const OPENMP = 'vcomp140.dll';
const VERSION = '14.52.37029.0';
// Keep downgrade and tampering fixtures newer when the bundled runtime is refreshed.
const [major, minor] = VERSION.split('.');
const NEXT_RELEASE = [major, Number(minor) + 1, 0, 0].join('.');
const SIGNER = 'CN=Microsoft Corporation, O=Microsoft Corporation, C=US';

/** @param {import('node:test').TestContext} t */
function scratch(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'ttsnative-cpp-runtime-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

/** @param {string} directory @param {string} name */
function dll(
  directory,
  name,
  { version = VERSION, signer = SIGNER, valid = true, machine = 0x8664 } = {},
) {
  mkdirSync(directory, { recursive: true });
  const header = Buffer.alloc(0x80);
  header.write('MZ');
  header.writeUInt32LE(0x40, 0x3c);
  header.writeUInt32LE(0x4550, 0x40);
  header.writeUInt16LE(machine, 0x44);
  const file = path.join(directory, name);
  writeFileSync(
    file,
    Buffer.concat([header, Buffer.from(JSON.stringify({ version, signer, valid, name }))]),
  );
  return file;
}

/** Stand-in for WinVerifyTrust metadata; packaging still reads and copies actual fixture files. @param {string[]} files */
const inspect = (files) =>
  files.map((file) => ({ file, ...JSON.parse(readFileSync(file).subarray(0x80).toString()) }));

test('a flat runtime requires both atomic wait and OpenMP', (t) => {
  const root = scratch(t);
  const files = CRT.map((name) => dll(root, name));
  assert.equal(redistributableFiles(root), null);
  files.push(dll(root, OPENMP));
  assert.deepEqual(redistributableFiles(root), files);
  rmSync(path.join(root, ATOMIC_WAIT));
  assert.equal(redistributableFiles(root), null);
});

test('Visual Studio discovery selects the OpenMP sibling from the same toolset family', (t) => {
  const root = scratch(t);
  const x64 = path.join(root, '14.52.37025', 'x64');
  const crt = path.join(x64, 'Microsoft.VC145.CRT');
  const files = CRT.map((name) => dll(crt, name));
  dll(path.join(x64, 'Microsoft.VC143.OpenMP'), OPENMP);
  assert.equal(redistributableFiles(x64), null);
  assert.equal(redistributableFiles(crt), null);
  files.push(dll(path.join(x64, 'Microsoft.VC145.OpenMP'), OPENMP));
  assert.deepEqual(redistributableFiles(x64), files);
  assert.deepEqual(redistributableFiles(crt), files);
  for (const name of CRT) dll(path.join(x64, 'Microsoft.VC143.CRT'), name);
  assert.deepEqual(redistributableFiles(x64), files);
});

test('the build only uses files inside a discovered Visual Studio redistributable root', (t) => {
  const root = scratch(t);
  const licensed = path.join(root, 'Studio', 'VC', 'Redist', 'MSVC');
  const available = path.join(licensed, '14.52.37029', 'x64');
  const files = [...CRT, OPENMP].map((name) => dll(available, name));
  const unrelated = path.join(root, 'System32');
  const debug = path.join(licensed, '14.52.37029', 'debug_nonredist', 'x64');
  for (const directory of [unrelated, debug]) {
    for (const name of [...CRT, OPENMP]) dll(directory, name);
  }
  const roots = [realpathSync(licensed)];
  assert.deepEqual(
    licensedRedistributableFiles(available, roots),
    files.map((file) => realpathSync(file)),
  );
  assert.equal(licensedRedistributableFiles(unrelated, roots), null);
  assert.equal(licensedRedistributableFiles(debug, roots), null);
  assert.equal(licensedRedistributableFiles(path.join(root, 'absent'), roots), null);
});

test('the manifest records each final signed x64 DLL from the selected toolset', (t) => {
  const root = scratch(t);
  const source = path.join(root, 'source');
  const python = path.join(root, 'python');
  const names = [...CRT, OPENMP];
  const files = names.map((name) => dll(source, name));
  dll(python, 'vcruntime140.dll', { version: '14.51.36247.0' });
  const shipped = copyCppRuntime(python, files, inspect);
  assert.deepEqual(
    shipped.map((part) => part.name),
    names,
  );
  for (const entry of shipped) {
    const installed = readFileSync(path.join(python, entry.name));
    assert.equal(entry.sha256, createHash('sha256').update(installed).digest('hex'));
    assert.equal(entry.version, VERSION);
    assert.deepEqual(installed, readFileSync(path.join(source, entry.name)));
  }
  const manifest = path.join(root, 'runtime-manifest.json');
  writeFileSync(manifest, JSON.stringify({ cppRuntime: { files: shipped } }));
  assert.doesNotThrow(() => verifyBundledCppRuntime(root));
  dll(python, OPENMP, { version: NEXT_RELEASE });
  assert.throws(() => verifyBundledCppRuntime(root), /packaged.+vcomp140/i);
});

test('OpenMP must be from the same release, signed by Microsoft, and built for x64', (t) => {
  const root = scratch(t);
  const source = path.join(root, 'source');
  const python = path.join(root, 'python');
  mkdirSync(python);
  const crt = CRT.map((name) => dll(source, name));
  for (const [metadata, expected] of /** @type {const} */ ([
    [{ version: '14.51.36247.0' }, /same redistributable version/],
    [{ version: '14.39.99999.0' }, /14\.40 or later/],
    [{ signer: 'O=Microsoft Corporation Example, C=US' }, /not signed by Microsoft/],
    [{ valid: false }, /not signed by Microsoft/],
    [{ machine: 0x14c }, /not an x64 library/],
  ])) {
    const openmp = dll(source, OPENMP, metadata);
    assert.throws(() => copyCppRuntime(python, [...crt, openmp], inspect), expected);
  }
});

test('staging refuses a downgrade and checks the final files again for signature validity', (t) => {
  const root = scratch(t);
  const source = path.join(root, 'source');
  const python = path.join(root, 'python');
  const files = [...CRT, OPENMP].map((name) => dll(source, name));
  const existing = dll(python, 'vcruntime140.dll', { version: NEXT_RELEASE });
  const newer = readFileSync(existing);
  assert.throws(() => copyCppRuntime(python, files, inspect), /has a newer vcruntime140\.dll/);
  assert.deepEqual(readFileSync(existing), newer);
  rmSync(existing);
  assert.throws(
    () =>
      copyCppRuntime(python, files, (paths) =>
        inspect(paths).map((file) =>
          file.file === path.join(python, OPENMP) ? { ...file, valid: false } : file,
        ),
      ),
    /vcomp140\.dll is not signed by Microsoft/,
  );
});
