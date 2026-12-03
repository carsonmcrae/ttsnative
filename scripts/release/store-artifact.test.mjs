// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the Windows package inspector against small synthetic MSIX archives.
 * Scope: Payload and block-map coverage, exact package identity, and signature footprint separation.
 * Does NOT belong: Treating a synthetic MSIX as an installable or signed Store package.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { zip } from '../agent/package.mjs';
import { compareMsixDirectory, inspectMsix, inspectStoreSubmission } from './store-artifact.mjs';

const binary = Buffer.from('synthetic executable');
const manifest =
  Buffer.from(`<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10">
  <Identity Name="CarsonMcRae.TTSNative" Publisher="CN=C4520066-EE1C-4415-98F3-3A007C6FA29A" Version="2.5.0.0" ProcessorArchitecture="x64" />
</Package>`);
const types = `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="exe" ContentType="application/octet-stream" />
</Types>`;

function mappedFiles() {
  return [
    { name: 'AppxManifest.xml', data: manifest },
    { name: 'TTSNative.exe', data: binary },
    { name: 'runtime/space%20file', data: Buffer.alloc(65537, 29) },
  ];
}

/** @param {ReturnType<typeof mappedFiles>} files */
function withBlockMap(files) {
  const rows = files.map(({ name, data }) => {
    const blocks = [];
    for (let offset = 0; offset < data.length; offset += 65536) {
      const hash = createHash('sha256')
        .update(data.subarray(offset, offset + 65536))
        .digest('base64');
      blocks.push(`<Block Hash="${hash}" />`);
    }
    return `<File Name="${decodeURIComponent(name).replaceAll('/', '\\')}" Size="${data.length}">${blocks.join('')}</File>`;
  });
  return [
    ...files,
    { name: '[Content_Types].xml', data: Buffer.from(types) },
    {
      name: 'AppxBlockMap.xml',
      data: Buffer.from(
        `<BlockMap xmlns="http://schemas.microsoft.com/appx/2010/blockmap" HashMethod="http://www.w3.org/2001/04/xmlenc#sha256">${rows.join('')}</BlockMap>`,
      ),
    },
  ];
}

test(
  'checks every payload block and distinguishes package bytes from signing footprints',
  { skip: process.platform !== 'win32' },
  async (t) => {
    const dir = await mkdtemp(path.join(tmpdir(), 'ttsnative-store-inspection-'));
    t.after(() => rm(dir, { recursive: true }));
    const file = path.join(dir, 'test.msix');
    const original = withBlockMap(mappedFiles());
    await writeFile(file, zip(original));
    const submission = inspectStoreSubmission(file, '2.5.0', { runtimeFiles: true });
    assert.equal(submission.version, '2.5.0.0');
    assert.equal(submission.installedFullName, null);
    assert.deepEqual(submission.runtimeFiles, {
      'space file': createHash('sha256').update(Buffer.alloc(65537, 29)).digest('hex'),
    });
    assert.throws(() => inspectStoreSubmission(file, '2.6.0'), /original unsigned MSIX/);
    await writeFile(
      file,
      zip([...original, { name: 'AppxSignature.p7x', data: Buffer.from('signature footprint') }]),
    );
    const withFootprint = inspectMsix(file);
    assert.throws(() => inspectStoreSubmission(file, '2.5.0'), /original unsigned MSIX/);
    assert.notEqual(withFootprint.sha256, submission.sha256);
    assert.equal(withFootprint.payloadSha256, submission.payloadSha256);
    assert.equal(withFootprint.blockMapSha256, submission.blockMapSha256);

    const altered = original.map((row) =>
      row.name === 'TTSNative.exe' ? { ...row, data: Buffer.alloc(binary.length) } : row,
    );
    await writeFile(file, zip(altered));
    assert.throws(() => inspectMsix(file), /Block digest mismatch/);
    await writeFile(
      file,
      zip([...original, { name: 'unmapped.dll', data: Buffer.from('extra payload') }]),
    );
    assert.throws(() => inspectMsix(file), /Part missing from block map/);
    await writeFile(file, zip(original.filter((row) => row.name !== 'TTSNative.exe')));
    assert.throws(() => inspectMsix(file), /missing block map part/);
  },
);

test(
  'requires all installed payload and signing bytes without asserting fixture Store identity',
  { skip: process.platform !== 'win32' },
  async (t) => {
    const dir = await mkdtemp(path.join(tmpdir(), 'ttsnative-store-installation-'));
    t.after(() => rm(dir, { recursive: true }));
    const file = path.join(dir, 'test.msix');
    const fixture = path.join(dir, 'installation');
    const unsigned = withBlockMap(mappedFiles());
    const signed = [
      ...unsigned,
      { name: 'AppxSignature.p7x', data: Buffer.from('synthetic signature footprint') },
      { name: 'AppxMetadata/CodeIntegrity.cat', data: Buffer.from('synthetic integrity catalog') },
    ];

    for (const { name, data } of signed) {
      const target = path.join(fixture, decodeURIComponent(name));
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, data);
    }
    await writeFile(file, zip(unsigned));
    assert.throws(() => compareMsixDirectory(file, fixture), /archive has no AppxSignature/);
    await writeFile(file, zip(signed));
    const observed = compareMsixDirectory(file, fixture);
    assert.equal(observed.signatureKind, null);
    assert.equal(observed.installedFullName, null);
    assert.deepEqual(observed.installedContents, {
      blockMapSha256: observed.blockMapSha256,
      manifestSha256: observed.manifestSha256,
      payloadSha256: observed.payloadSha256,
      signatureFootprintSha256: observed.signatureFootprintSha256,
    });

    for (const { name, data } of signed.filter(({ name }) => name !== '[Content_Types].xml')) {
      const target = path.join(fixture, decodeURIComponent(name));
      await writeFile(target, 'changed');
      assert.throws(() => compareMsixDirectory(file, fixture), /does not match signed archive/);
      await writeFile(target, data);
    }
    await rm(path.join(fixture, 'AppxSignature.p7x'));
    assert.throws(() => compareMsixDirectory(file, fixture), /Cannot read installed package part/);
  },
);
