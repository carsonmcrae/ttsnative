// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Ship the Microsoft Visual C++ runtime with the bundled Python, and prove that nothing in the
 *   runtime needs a DLL a clean Windows PC lacks.
 * Scope: Copies the Microsoft-signed x64 CRT and OpenMP libraries next to python.exe from one
 *   Visual Studio redistributable release (found with vswhere or TTSNATIVE_VC_REDIST_DIR), keeping newer
 *   verified libraries already there. Records the shipped versions and SHA-256. Then reads every
 *   .dll, .pyd and .exe in the runtime and fails on
 *   any import that is neither shipped nor part of Windows. Build machines have the C++ runtime
 *   installed system-wide, so a missing copy only shows on a clean PC: ONNX Runtime fails to load and
 *   the default voice can't speak. Usage: `node scripts/desktop/cpp-runtime.mjs <runtime folder>`
 *   checks an existing runtime.
 * Does NOT belong: Parsing PE files (lib/pe-imports.mjs) or the rest of the runtime (build-runtime.mjs).
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { BootstrapError, ok, printFailure, step } from '../lib/log.mjs';
import { missingImports, peImports } from '../lib/pe-imports.mjs';

const CRT_FILES = ['msvcp140.dll', 'msvcp140_1.dll', 'vcruntime140.dll', 'vcruntime140_1.dll'];
const OPENMP = 'vcomp140.dll';
const FILES = [...CRT_FILES, OPENMP];
const CRT_DIRECTORY = /^(Microsoft\.VC\d+)\.CRT$/i;
const MICROSOFT = /(?:^|,\s*)O="?Microsoft Corporation"?(?:\s*,|$)/;
/** Libraries built with MSVC 14.40 or later need a C++ runtime at least that new. */
const MINIMUM = '14.40';
const WINDOWS = process.env.SystemRoot ?? String.raw`C:\Windows`;
const POWERSHELL = path.join(WINDOWS, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

/** @param {string} a @param {string} b */
function compareDotted(a, b) {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference) return Math.sign(difference);
  }
  return 0;
}

/** Locate a flat redistributable or a matched Visual Studio CRT and OpenMP pair. @param {string} directory */
export function redistributableFiles(directory) {
  if (!statSync(directory, { throwIfNoEntry: false })?.isDirectory()) return null;
  const flat = FILES.map((name) => path.join(directory, name));
  if (complete(flat)) return flat;
  const ownFamily = CRT_DIRECTORY.exec(path.basename(directory));
  const crtDirectories = ownFamily
    ? [directory]
    : readdirSync(directory, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && CRT_DIRECTORY.test(entry.name))
        .map((entry) => path.join(directory, entry.name))
        .sort((left, right) => right.localeCompare(left, 'en', { numeric: true }));
  for (const crt of crtDirectories) {
    const openmp = path.basename(crt).replace(/\.CRT$/i, '.OpenMP');
    const files = [
      ...CRT_FILES.map((name) => path.join(crt, name)),
      path.join(path.dirname(crt), openmp, OPENMP),
    ];
    if (complete(files)) return files;
  }
  return null;
}

/** @param {string[]} files */
function complete(files) {
  return files.every((file) => statSync(file, { throwIfNoEntry: false })?.isFile());
}

/** The redistributable files of the newest Visual Studio, or the path named in the environment. */
function redistSource() {
  const named = process.env.TTSNATIVE_VC_REDIST_DIR;
  if (named) {
    const folder = path.resolve(named);
    const files = redistributableFiles(folder) ?? redistributableFiles(path.join(folder, 'x64'));
    if (files) return { files, source: 'TTSNATIVE_VC_REDIST_DIR' };
    throw new BootstrapError('TTSNATIVE_VC_REDIST_DIR is missing the x64 CRT or OpenMP files.', [
      `Use a flat folder with ${FILES.join(', ')}, or a Visual Studio redistributable with matched CRT and OpenMP folders.`,
    ]);
  }
  const programs = process.env['ProgramFiles(x86)'] ?? String.raw`C:\Program Files (x86)`;
  const vswhere = path.join(programs, 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');
  const studio = existsSync(vswhere)
    ? spawnSync(vswhere, ['-latest', '-products', '*', '-property', 'installationPath'], {
        encoding: 'utf8',
        windowsHide: true,
      }).stdout.trim()
    : '';
  const root = studio && path.join(studio, 'VC', 'Redist', 'MSVC');
  const versions =
    root && existsSync(root) ? readdirSync(root).filter((n) => /^\d+(\.\d+)+$/.test(n)) : [];
  for (const version of versions.toSorted((a, b) => compareDotted(b, a))) {
    const files = redistributableFiles(path.join(root, version, 'x64'));
    if (files) return { files, source: `Visual Studio redistributable ${version}` };
  }
  throw new BootstrapError('The Microsoft Visual C++ redistributable files were not found.', [
    'Install Visual Studio or its Build Tools with the C++ workload, or set TTSNATIVE_VC_REDIST_DIR',
    'to a trusted x64 redistributable containing the matching CRT and OpenMP libraries.',
  ]);
}

/** @typedef {{ file: string, valid: boolean, signer: string, version: string }} RuntimeFile */

/**
 * Each file's Authenticode signature and file version, read by Windows itself.
 * @param {string[]} files
 * @returns {RuntimeFile[]}
 */
function describe(files) {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$env:TTSNATIVE_FILES.Split('|') | ForEach-Object {",
    '  $s = Get-AuthenticodeSignature -LiteralPath $_',
    '  $v = (Get-Item -LiteralPath $_).VersionInfo',
    "  [pscustomobject]@{ file = $_; valid = ($s.Status -eq 'Valid'); signer = [string]$s.SignerCertificate.Subject;",
    "    version = '{0}.{1}.{2}.{3}' -f $v.FileMajorPart, $v.FileMinorPart, $v.FileBuildPart, $v.FilePrivatePart }",
    '} | ConvertTo-Json -Compress',
  ].join('\n');
  const result = spawnSync(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8',
    windowsHide: true,
    env: { ...process.env, TTSNATIVE_FILES: files.join('|') },
  });
  if (result.status !== 0)
    throw new BootstrapError(
      `Couldn't read the signatures: ${result.stderr?.trim() || result.error?.message || 'PowerShell exited unexpectedly.'}`,
    );
  const parsed = JSON.parse(result.stdout);
  return Array.isArray(parsed) ? parsed : [parsed];
}

/** @param {Buffer} image */
function isX64(image) {
  if (image.length < 64 || image.readUInt16LE(0) !== 0x5a4d) return false;
  const pe = image.readUInt32LE(0x3c);
  return (
    pe + 6 <= image.length &&
    image.readUInt32LE(pe) === 0x4550 &&
    image.readUInt16LE(pe + 4) === 0x8664
  );
}

/** Read the final bytes and fail closed on unexpected versions, signatures, or architecture. @param {RuntimeFile} file */
function verifiedRuntime(file) {
  if (!file.valid || !MICROSOFT.test(file.signer)) {
    throw new BootstrapError(`${file.file} is not signed by Microsoft.`);
  }
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(file.version) || compareDotted(file.version, MINIMUM) < 0) {
    throw new BootstrapError(
      `${file.file} is version ${file.version}; ${MINIMUM} or later is needed.`,
    );
  }
  const bytes = readFileSync(file.file);
  if (!isX64(bytes)) throw new BootstrapError(`${file.file} is not an x64 library.`);
  return bytes;
}

/** Stage the verified release and record the files that will actually ship. @param {string} pythonDir @param {string[]} files @param {typeof describe} [inspect] */
export function copyCppRuntime(pythonDir, files, inspect = describe) {
  const offered = inspect(files);
  for (const file of offered) verifiedRuntime(file);
  if (new Set(offered.map((file) => file.version)).size !== 1) {
    throw new BootstrapError(
      'Use the CRT and OpenMP libraries from the same redistributable version.',
    );
  }
  const targets = FILES.map((name) => path.join(pythonDir, name));
  const present = targets.filter((file) => existsSync(file));
  const current = new Map(
    (present.length ? inspect(present) : []).map((file) => [
      path.basename(file.file).toLowerCase(),
      file,
    ]),
  );
  for (const file of offered) {
    const name = path.basename(file.file).toLowerCase();
    const installed = current.get(name);
    if (installed && compareDotted(installed.version, file.version) > 0) {
      verifiedRuntime(installed);
    } else {
      copyFileSync(file.file, path.join(pythonDir, name));
    }
  }
  return inspect(targets).map((file) => ({
    name: path.basename(file.file).toLowerCase(),
    version: file.version,
    sha256: createHash('sha256').update(verifiedRuntime(file)).digest('hex'),
  }));
}

/** @param {string} pythonDir */
export function bundleCppRuntime(pythonDir) {
  const { files, source } = redistSource();
  step(`Microsoft Visual C++ runtime (${source})…`);
  return { source, files: copyCppRuntime(pythonDir, files) };
}

/**
 * Fails when any binary in the runtime imports a DLL that is neither shipped nor part of Windows.
 * @param {string} runtimeDir
 */
export function checkRuntimeDlls(runtimeDir) {
  const system32 = path.join(WINDOWS, 'System32');
  const binaries = /** @type {string[]} */ (readdirSync(runtimeDir, { recursive: true }))
    .filter((file) => /\.(dll|pyd|exe)$/i.test(file))
    .map((file) => ({
      path: file.split(path.sep).join('/'),
      imports: peImports(readFileSync(path.join(runtimeDir, file))) ?? [],
    }));
  const missing = missingImports(binaries, {
    appDir: 'python',
    isWindowsDll: (name) => existsSync(path.join(system32, name)),
  });
  if (missing.size) {
    throw new BootstrapError(
      'The runtime needs DLLs that neither ship with it nor come with Windows.',
      [...missing].map(([dll, users]) => `${dll}: needed by ${users.slice(0, 3).join(', ')}`),
    );
  }
  return binaries.length;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const count = checkRuntimeDlls(path.resolve(process.argv[2] ?? 'apps/desktop/runtime'));
    ok(`All ${count} programs and libraries find every DLL they load`);
  } catch (error) {
    printFailure(error);
    process.exit(1);
  }
}
