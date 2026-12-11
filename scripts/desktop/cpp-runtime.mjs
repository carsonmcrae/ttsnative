// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Ship the Microsoft Visual C++ runtime with the bundled Python, and prove that nothing in the
 *   runtime needs a DLL a clean Windows PC lacks.
 * Scope: Copies the Microsoft-signed x64 CRT and OpenMP libraries next to python.exe from one
 *   installed Visual Studio redistributable release found with vswhere. TTSNATIVE_VC_REDIST_DIR can
 *   select a toolset within those installations. Records the shipped versions and SHA-256. Then reads every
 *   .dll, .pyd and .exe in the runtime and fails on
 *   any import that is neither shipped nor part of Windows. Build machines have the C++ runtime
 *   installed system-wide, so a missing copy only shows on a clean PC: ONNX Runtime fails to load and
 *   the default voice can't speak. Usage: `node scripts/desktop/cpp-runtime.mjs <runtime folder>`
 *   checks an existing runtime.
 * Does NOT belong: Parsing PE files (lib/pe-imports.mjs) or the rest of the runtime (build-runtime.mjs).
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { BootstrapError, ok, printFailure, step } from '../lib/log.mjs';
import { missingImports, peImports } from '../lib/pe-imports.mjs';

const CRT_FILES = [
  'msvcp140.dll',
  'msvcp140_1.dll',
  'msvcp140_atomic_wait.dll',
  'vcruntime140.dll',
  'vcruntime140_1.dll',
];
const OPENMP = 'vcomp140.dll';
const FILES = [...CRT_FILES, OPENMP];
const CRT_DIRECTORY = /^(Microsoft\.VC\d+)\.CRT$/i;
const RELEASE_VERSION = /^\d+(\.\d+)+$/;
const RELEASE_FAMILY = /^Microsoft\.VC\d+\.(?:CRT|OpenMP)$/i;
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

/** Use the registered Visual Studio installations, including Build Tools. */
function installedRedistRoots() {
  const programs = process.env['ProgramFiles(x86)'] ?? String.raw`C:\Program Files (x86)`;
  const vswhere = path.join(programs, 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');
  if (!existsSync(vswhere)) return [];
  const result = spawnSync(vswhere, ['-products', '*', '-property', 'installationPath'], {
    encoding: 'utf8',
    windowsHide: true,
  });
  if (result.status !== 0)
    throw new BootstrapError('Could not discover installed Visual Studio toolsets.');
  return result.stdout
    .split(/\r?\n/)
    .map((studio) => studio.trim())
    .filter(Boolean)
    .map((studio) => path.join(realpathSync(studio), 'VC', 'Redist', 'MSVC'))
    .filter((root) => existsSync(root) && path.relative(root, realpathSync(root)) === '');
}

/** @param {string} directory @param {string[]} roots */
export function licensedRedistributableFiles(directory, roots) {
  const files =
    redistributableFiles(directory) ?? redistributableFiles(path.join(directory, 'x64'));
  if (!files) return null;
  const paths = files.map((file) => realpathSync(file));
  const under = (/** @type {string} */ root) =>
    paths.every((file) => {
      const relative = path.relative(root, file);
      const parts = relative.split(path.sep);
      const [version, architecture, family] = parts;
      return (
        !path.isAbsolute(relative) &&
        RELEASE_VERSION.test(version ?? '') &&
        architecture?.toLowerCase() === 'x64' &&
        FILES.includes(parts.at(-1)?.toLowerCase() ?? '') &&
        (parts.length === 3 || (parts.length === 4 && RELEASE_FAMILY.test(family ?? '')))
      );
    });
  return roots.some(under) ? paths : null;
}

/** The redistributable files of the newest installed toolset, or its explicit directory. */
function redistSource() {
  const roots = installedRedistRoots();
  const named = process.env.TTSNATIVE_VC_REDIST_DIR;
  if (named) {
    const files = licensedRedistributableFiles(path.resolve(named), roots);
    if (files)
      return { files, source: 'Installed Visual Studio redistributable (explicit toolset)' };
    throw new BootstrapError(
      'Select a licensed x64 CRT and OpenMP toolset under Visual Studio VC/Redist/MSVC.',
    );
  }
  const toolsets = roots.flatMap((root) =>
    readdirSync(root)
      .filter((name) => RELEASE_VERSION.test(name))
      .map((version) => ({ root, version })),
  );
  for (const { root, version } of toolsets.toSorted((a, b) =>
    compareDotted(b.version, a.version),
  )) {
    const files = licensedRedistributableFiles(path.join(root, version, 'x64'), [root]);
    if (files) return { files, source: `Installed Visual Studio redistributable ${version}` };
  }
  throw new BootstrapError('The Microsoft Visual C++ redistributable files were not found.', [
    'Install Visual Studio or its Build Tools with the C++ workload, or set TTSNATIVE_VC_REDIST_DIR',
    'to an installed Visual Studio x64 redistributable containing the matching CRT and OpenMP libraries.',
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
      throw new BootstrapError(
        `The bundled Python has a newer ${name} than the chosen redistributable. Update Visual Studio Build Tools.`,
      );
    }
  }
  for (const file of offered)
    copyFileSync(file.file, path.join(pythonDir, path.basename(file.file)));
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

/** Bind the DLLs at the distribution boundary to the manifest made during staging. @param {string} runtime */
export function verifyBundledCppRuntime(runtime) {
  const manifest = /** @type {{ cppRuntime?: { files?: { name: string, sha256: string }[] } }} */ (
    JSON.parse(readFileSync(path.join(runtime, 'runtime-manifest.json'), 'utf8'))
  );
  const entries = manifest.cppRuntime?.files;
  if (!Array.isArray(entries) || entries.length !== FILES.length) {
    throw new BootstrapError('The packaged Microsoft runtime manifest is incomplete.');
  }
  const expected = new Map(entries.map(({ name, sha256 }) => [name, sha256]));
  for (const name of FILES) {
    const bytes = readFileSync(path.join(runtime, 'python', name));
    if (!isX64(bytes) || createHash('sha256').update(bytes).digest('hex') !== expected.get(name)) {
      throw new BootstrapError(`Packaged Microsoft runtime verification failed for ${name}.`);
    }
  }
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
