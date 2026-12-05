// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the actual release package runtime against the locked, verified build inputs.
 * Scope: The direct installer during its existing smoke test, the Store submission's verified
 *   archive entries, and promotion checks for the two resulting attested receipts.
 * Does NOT belong: Preparing the runtime, installing the Store package, or resolving dependencies.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { verifyBundledCppRuntime } from '../desktop/cpp-runtime.mjs';
import { readToolchain, repoRoot, serverDir, toolsDir } from '../lib/paths.mjs';
import { clearDanglingCertificateTable } from '../lib/pe-certificates.mjs';
import { certifiedArtifacts, hashFile, windowsFiles } from './artifact-certification.mjs';
import { inspectStoreSubmission } from './store-artifact.mjs';

const desktop = path.join(repoRoot, 'apps/desktop');
const staged = path.join(desktop, 'runtime');
const worker = path.join(repoRoot, 'apps/chatterbox-worker');
const designer = 'ltts/engines/voice_designer_assets';
const sitePackages = 'python/Lib/site-packages/';
const sha256 = /^[a-f0-9]{64}$/;
const storeExclusion = `${sitePackages}docx/templates/default-docx-template/`;
const receiptFilename = (/** @type {string} */ channel) =>
  `desktop-runtime-${channel}-inventory.json`;

/** @param {string} file */
function json(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** @param {string} root @param {boolean} [store] */
export async function inventoryRuntime(root, store = false) {
  /** @type {Record<string,string>} */
  const files = Object.create(null);
  const entries = readdirSync(root, { recursive: true, withFileTypes: true });
  const names = new Set();
  for (const entry of entries) {
    if (entry.isDirectory()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const name = path.relative(root, file).split(path.sep).join('/');
    if (!entry.isFile() || names.has(name.toLowerCase()) || !validPart(name)) {
      throw new Error(`Invalid package part: ${name}.`);
    }
    names.add(name.toLowerCase());
    // The Store layout drops the unused loose template and clears dangling PE signature pointers.
    // Apply the same PE transformation to expected bytes in memory; never edit the build outputs.
    if (store && name.startsWith(storeExclusion)) continue;
    if (store && /\.(exe|dll|pyd)$/i.test(name)) {
      const contents = readFileSync(file);
      clearDanglingCertificateTable(contents);
      files[name] = createHash('sha256').update(contents).digest('hex');
    } else {
      files[name] = await hashFile(file);
    }
  }
  return Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b, 'en')));
}

/** @param {string} name */
function validPart(name) {
  return (
    !/[\\:\r\n]/.test(name) &&
    name.split('/').every((part) => part && part !== '.' && part !== '..')
  );
}

/** @param {Record<string,string>} expected @param {Record<string,string>} actual */
export function compareRuntime(expected, actual) {
  for (const [name, hash] of Object.entries(expected)) {
    if (actual[name] !== hash)
      throw new Error(`Missing or changed packaged runtime part: ${name}.`);
  }
  for (const name of Object.keys(actual)) {
    if (!Object.hasOwn(expected, name))
      throw new Error(`Unexpected packaged runtime part: ${name}.`);
  }
}

/** @param {string} name @param {string} source @param {Record<string,string>} files */
async function compareSource(name, source, files) {
  if (files[name] !== (await hashFile(source)))
    throw new Error(`Packaged source differs at ${name}.`);
}

/** @param {string} root @param {string} version @param {Record<string,string>} files */
async function verifyInputs(root, version, files) {
  const manifest = json(path.join(root, 'runtime-manifest.json'));
  const desktopPin = json(path.join(desktop, 'runtime.json'));
  const uv = readToolchain().uv;
  await compareSource('uv/uv.exe', path.join(toolsDir, 'uv', uv.version, 'uv.exe'), files);
  if (manifest.uv.version !== uv.version || manifest.uv.sha256 !== files['uv/uv.exe']) {
    throw new Error('The packaged uv does not match the verified toolchain and runtime manifest.');
  }
  for (const name of ['pyproject.toml', 'uv.lock']) {
    await compareSource(`worker/${name}`, path.join(worker, name), files);
  }
  for (const name of ['windows-runtime.json', 'models.json']) {
    const relative = `${designer}/${name}`;
    await compareSource(`${sitePackages}${relative}`, path.join(serverDir, 'src', relative), files);
  }
  const serverLock = await hashFile(path.join(serverDir, 'uv.lock'));
  if (
    manifest.serverLockSha256 !== serverLock ||
    manifest.workerLockSha256 !== files['worker/uv.lock']
  ) {
    throw new Error('Packaged runtime lock digests differ from the candidate source.');
  }
  const models = json(path.join(serverDir, 'src/ltts/modelstore/manifest.json')).artifacts;
  /** @type {{id:string,files:{name:string,sha256:string}[]}[]} */
  const expectedModels = desktopPin.bundledModels.map((/** @type {string} */ id) => ({
    id,
    files: models[id].files,
  }));
  if (JSON.stringify(manifest.models) !== JSON.stringify(expectedModels)) {
    throw new Error('The bundled model manifest differs from the verified model pins.');
  }
  for (const model of expectedModels) {
    for (const /** @type {{name:string, sha256:string}} */ file of model.files) {
      if (files[`models/${model.id}/${file.name}`] !== file.sha256) {
        throw new Error(`Packaged model digest differs for ${model.id}/${file.name}.`);
      }
    }
  }
  const metadata = JSON.parse(
    execFileSync(
      path.join(root, 'python/python.exe'),
      [
        '-I',
        '-B',
        path.join(repoRoot, 'scripts/release/runtime-distributions.py'),
        path.join(toolsDir, 'desktop-cache/server-requirements.txt'),
        version,
      ],
      { encoding: 'utf8', windowsHide: true },
    ),
  );
  if (metadata.python !== desktopPin.python || metadata.python !== manifest.python.version) {
    throw new Error('The packaged Python interpreter differs from the release pin.');
  }
  return {
    python: metadata.python,
    distributions: metadata.distributions,
    uv: { version: manifest.uv.version, sha256: manifest.uv.sha256 },
    cppRuntime: manifest.cppRuntime.files.map(
      (/** @type {{name:string,version:string,sha256:string}} */ file) => ({
        name: file.name,
        version: file.version,
        sha256: file.sha256,
      }),
    ),
    models: expectedModels.map(({ id, files: modelFiles }) => ({
      id,
      files: modelFiles.map((/** @type {{name:string,sha256:string}} */ file) => ({
        name: file.name,
        sha256: file.sha256,
      })),
    })),
  };
}

/** @param {'direct'|'store'} channel @param {string} packageFile @param {string} version @param {string} out @param {string} runtime */
export async function recordRuntime(channel, packageFile, version, out, runtime) {
  const files = await inventoryRuntime(runtime);
  let packaged = files;
  let assetSha256;
  if (channel === 'direct') {
    compareRuntime(await inventoryRuntime(staged), packaged);
  } else {
    const submission = inspectStoreSubmission(packageFile, version, { runtimeFiles: true });
    packaged = submission.runtimeFiles;
    compareRuntime(await inventoryRuntime(staged, true), packaged);
    assetSha256 = submission.sha256;
  }
  const versions = await verifyInputs(runtime, version, files);
  verifyBundledCppRuntime(runtime);
  const receipt = {
    format: 1,
    channel,
    version,
    asset: path.basename(packageFile),
    assetSha256: assetSha256 ?? (await hashFile(packageFile)),
    source: { commit: process.env.GITHUB_SHA, ref: process.env.GITHUB_REF },
    versions,
    runtimeFiles: packaged,
  };
  writeFileSync(path.join(out, receiptFilename(channel)), `${JSON.stringify(receipt, null, 2)}\n`);
}

/** @param {Record<string, unknown> | undefined} files */
function validRuntimeHashes(files) {
  return (
    files != null &&
    Object.hasOwn(files, 'runtime-manifest.json') &&
    Object.entries(files).every(
      ([name, hash]) => validPart(name) && typeof hash === 'string' && sha256.test(hash),
    )
  );
}

/** @param {string} version @param {string} dir @param {Record<string, unknown>} [report] */
export function verifyReceipts(
  version,
  dir,
  report = json(path.join(repoRoot, 'docs/readiness', version, 'data-preservation.json')),
) {
  const cert = certifiedArtifacts(report, version);
  if (!cert) throw new Error('Missing or invalid Windows artifact certification.');
  const assets = windowsFiles(version);
  const files = readdirSync(dir, { withFileTypes: true });
  if (
    files.length !== 2 ||
    files.some(
      (file) =>
        !file.isFile() ||
        !['direct', 'store'].some((channel) => file.name === receiptFilename(channel)),
    )
  ) {
    throw new Error('Expected exactly the direct and Store runtime inventory receipts.');
  }
  for (const [channel, key] of /** @type {const} */ ([
    ['direct', 'nsis'],
    ['store', 'storeSubmission'],
  ])) {
    const receipt = json(path.join(dir, receiptFilename(channel)));
    const source = receipt.source ?? {};
    if (
      receipt.format !== 1 ||
      receipt.channel !== channel ||
      receipt.version !== version ||
      receipt.asset !== assets[key] ||
      receipt.assetSha256 !== cert.files[key] ||
      source.commit !== cert.commit ||
      source.ref !== `refs/tags/${cert.tag}` ||
      !validRuntimeHashes(receipt.runtimeFiles)
    ) {
      throw new Error(`The ${channel} runtime inventory does not match the certified package.`);
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [mode, version = '', input = '', out = ''] = process.argv.slice(2);
  windowsFiles(version);
  if (mode === 'store' && input && out) await recordRuntime('store', input, version, out, staged);
  else if (mode === 'verify' && input) verifyReceipts(version, input);
  else
    throw new Error(
      'Use store <version> <MSIX> <output folder> or verify <version> <receipt folder>.',
    );
}
