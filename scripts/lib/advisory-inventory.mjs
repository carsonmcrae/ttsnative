// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Derive advisory inventory from the actual locked and optional runtime sources.
 * Scope: Platform-specific Python variants, Windows optional manifests, and native runtime pins.
 * Does NOT belong: Querying remote advisory services or applying audit gates.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { BootstrapError } from './log.mjs';
import { readToolchain, repoRoot, serverDir } from './paths.mjs';
import { pillowBackportVersion, verifyPillowBackport } from './pillow-backport.mjs';

export const workerDir = path.join(repoRoot, 'apps', 'chatterbox-worker');
const engineDir = path.join(serverDir, 'src', 'ltts', 'engines');

/** @typedef {{ package: { ecosystem: 'PyPI' | 'GIT', name: string }, version: string } | { commit: string }} OsvQuery */
/**
 * @typedef {{ name: string, version: string, scope: string, gated: boolean,
 *   marker?: string, query?: OsvQuery, coverage?: string,
 *   verifiedBackport?: ReturnType<typeof verifyPillowBackport> }} InventoryEntry
 */

/** @param {string} file */
function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** @param {string} name */
function pythonName(name) {
  return name.toLowerCase().replace(/[-_.]+/g, '-');
}

/** @param {string} file */
function wheelPin(file) {
  return /^([A-Za-z0-9_]+)-([A-Za-z0-9_.+!]+)-(?:[^-]+-)?[^-]+-[^-]+-[^-]+\.whl$/.exec(file);
}

/**
 * Preserve the exact installed version for evidence, while querying the public Python release.
 * The +cpu/+cu126 build suffix is local distribution metadata, not a different PyPI release.
 * @param {string} name @param {string} version @param {string} scope
 * @param {boolean} gated @param {string} [marker]
 * @returns {InventoryEntry}
 */
export function pythonPackage(name, version, scope, gated, marker) {
  return {
    name,
    version,
    scope,
    gated,
    ...(marker ? { marker } : {}),
    query: {
      package: { ecosystem: 'PyPI', name: pythonName(name) },
      version: version.split('+', 1)[0] ?? version,
    },
  };
}

/**
 * uv includes marker-qualified package variants in the CycloneDX export. Audit the union directly
 * rather than asking pip to interpret that union with the CI runner's environment.
 * @param {any} bom @param {string} scope
 * @returns {InventoryEntry[]}
 */
export function pythonInventory(bom, scope) {
  if (!Array.isArray(bom?.components) || bom.components.length === 0) {
    throw new BootstrapError(scope + ' lock export contains no package inventory.');
  }
  return bom.components.map(
    (
      /** @type {{ name?: string, version?: string, properties?: {name: string, value: string}[],
       *   externalReferences?: Parameters<typeof verifyPillowBackport>[0] }} */ item,
    ) => {
      if (
        typeof item.name !== 'string' ||
        !item.name ||
        typeof item.version !== 'string' ||
        !item.version
      ) {
        throw new BootstrapError(
          scope + ' lock export contains a package without an exact version.',
        );
      }
      const marker = item.properties?.find((property) => property.name === 'uv:package:marker');
      const entry = pythonPackage(item.name, item.version, scope, true, marker?.value);
      if (
        (scope === 'Chatterbox / CPU' || scope === 'Chatterbox / CUDA') &&
        pythonName(item.name) === 'pillow' &&
        item.version === pillowBackportVersion
      ) {
        entry.verifiedBackport = verifyPillowBackport(
          item.externalReferences ?? [],
          readJson(path.join(repoRoot, 'vendor', 'pillow', 'backport.json')),
        );
      }
      return entry;
    },
  );
}

/** @param {string} file @param {unknown} origin @param {unknown} size @param {unknown} digest */
function validDesignerArtifact(file, origin, size, digest) {
  return (
    typeof origin === 'string' &&
    origin.startsWith('https://') &&
    decodeURIComponent(new URL(origin).pathname).split('/').at(-1) === file &&
    typeof size === 'number' &&
    Number.isSafeInteger(size) &&
    size > 0 &&
    typeof digest === 'string' &&
    /^[a-f0-9]{64}$/.test(digest)
  );
}

/** @param {any} pins @returns {InventoryEntry[]} */
export function designerInventory(pins) {
  if (!Array.isArray(pins) || pins.length === 0) {
    throw new BootstrapError('The Voice Designer wheel manifest is empty.');
  }
  const names = new Set();
  return pins.map((/** @type {unknown[]} */ pin) => {
    if (!Array.isArray(pin) || pin.length !== 6) {
      throw new BootstrapError('A Voice Designer dependency has an incomplete artifact pin.');
    }
    const [name, version, file, origin, size, digest] = pin;
    if (typeof name !== 'string' || typeof version !== 'string' || typeof file !== 'string') {
      throw new BootstrapError('A Voice Designer dependency lacks an exact artifact and version.');
    }
    const canonical = pythonName(name);
    const fromFile = wheelPin(file) ?? /^([A-Za-z0-9_.-]+)-([A-Za-z0-9_.+!]+)\.tar\.gz$/.exec(file);
    if (!fromFile?.[1] || pythonName(fromFile[1]) !== canonical || fromFile[2] !== version) {
      throw new BootstrapError('The Voice Designer version does not match its artifact: ' + file);
    }
    if (!validDesignerArtifact(file, origin, size, digest) || names.has(canonical)) {
      throw new BootstrapError(
        'A Voice Designer dependency has an invalid or duplicate artifact pin: ' + name,
      );
    }
    names.add(canonical);
    return pythonPackage(name, version, 'Voice Designer / Windows', false);
  });
}

/** @param {string} source @returns {InventoryEntry[]} */
export function cudaInventory(source) {
  const scope = 'Kokoro CUDA / Windows';
  const artifactFiles = [...source.matchAll(/\bArtifactFile\(\s*"([^"]+)"/g)];
  const registered = [...source.matchAll(/\bArtifactFile\(/g)];
  if (!registered.length || registered.length !== artifactFiles.length) {
    throw new BootstrapError('Cannot enumerate the Kokoro CUDA wheel manifest.');
  }
  return artifactFiles.map(([, filename]) => {
    const wheel = wheelPin(filename ?? '');
    if (!wheel?.[1] || !wheel[2]) {
      throw new BootstrapError('Cannot read the pinned Kokoro CUDA wheel: ' + filename);
    }
    return pythonPackage(wheel[1], wheel[2], scope, false);
  });
}

/**
 * Require a coverage entry whenever the server engine registry or installer choices change.
 * A source structure that the guard cannot read fails the audit.
 * @param {string} setupSource @param {string} engineSource
 */
export function optionalCoverage(setupSource, engineSource) {
  const setupCoverage = {
    piper: 'Server Python lock (CPU ONNX Runtime for Piper and Piper Russian).',
    chatterbox: 'Chatterbox CPU and CUDA locks and the interpreter inventory.',
    'qwen-designer': 'Voice Designer Windows wheel manifest and pinned CPython.',
    'kokoro-cuda': 'Kokoro CUDA Windows wheel manifest.',
    'local-assistant':
      'Server Python lock for the API client. Ollama and llama.cpp are installed externally; their installed versions are host-specific.',
  };
  const engineCoverage = {
    KokoroEngine: 'Server Python lock for CPU; Kokoro CUDA wheel manifest for the accelerator.',
    PiperEngine: setupCoverage.piper,
    ChatterboxEngine: setupCoverage.chatterbox,
    QwenDesignerEngine: setupCoverage['qwen-designer'],
  };
  const setup = /^_COMPONENTS = \(([^)]*)\)$/m.exec(setupSource)?.[1]?.trim();
  if (!setup || !/^(?:"[a-z][a-z0-9-]*"\s*,\s*)*"[a-z][a-z0-9-]*",?$/.test(setup)) {
    throw new BootstrapError('Cannot read the optional setup component registry.');
  }
  const defaultFactory = /factory = engine_factory or \(\s*lambda s, m: \[([^\]]+)\]\s*\)/.exec(
    engineSource,
  )?.[1];
  const constructors = defaultFactory
    ?.trim()
    .split(/\r?\n/)
    .map((line) => {
      return /^\s*(\w+)\([^()]*\),\s*$/.exec(line)?.[1];
    });
  if (!constructors?.length || constructors.some((name) => !name)) {
    throw new BootstrapError('Cannot read the production server engine registry.');
  }
  const setupIds = [...setup.matchAll(/"([^"]+)"/g)].map((match) => match[1] ?? '');
  for (const id of setupIds) {
    if (!Object.hasOwn(setupCoverage, id)) {
      throw new BootstrapError(
        'Add advisory coverage for the optional setup component ' + id + '.',
      );
    }
  }
  for (const name of constructors) {
    if (!name || !Object.hasOwn(engineCoverage, name)) {
      throw new BootstrapError('Add advisory coverage for the registered engine ' + name + '.');
    }
  }
  return { setupCoverage, engineCoverage };
}

/** @param {string} file @param {RegExp} pattern @param {string} label */
function sourcePin(file, pattern, label) {
  const pin = pattern.exec(readFileSync(file, 'utf8'))?.[1];
  if (!pin) throw new BootstrapError('Cannot read the pinned ' + label + ' version from ' + file);
  return pin;
}

/**
 * @param {string} name @param {string} repo @param {string} tag @param {string} scope
 * @returns {InventoryEntry}
 */
function gitPackage(name, repo, tag, scope) {
  return {
    name,
    version: tag,
    scope,
    gated: false,
    query: {
      package: { ecosystem: 'GIT', name: 'https://github.com/' + repo + '.git' },
      version: tag,
    },
  };
}

function nativeInventory() {
  const webview = readJson(path.resolve(repoRoot, 'apps/desktop/src-tauri/tauri.conf.json')).bundle
    ?.windows?.webviewInstallMode?.type;
  if (webview !== 'downloadBootstrapper') {
    throw new BootstrapError('Add advisory coverage for the new WebView2 installation mode.');
  }
  const desktopPin = readJson(path.resolve(repoRoot, 'apps/desktop/runtime.json')).python;
  if (typeof desktopPin !== 'string' || !desktopPin) {
    throw new BootstrapError(
      'The bundled Python version is absent from apps/desktop/runtime.json.',
    );
  }
  const designerPin = sourcePin(
    path.join(engineDir, 'qwen_designer_artifacts.py'),
    /^PYTHON_VERSION = "([\d.]+)"$/m,
    'Voice Designer Python',
  );
  const windowsWhisperPath = path.join(serverDir, 'src/ltts/dictation.py');
  const windowsWhisper = sourcePin(
    windowsWhisperPath,
    /ggml-org\/whisper\.cpp\/releases\/download\/(b\d+)\//,
    'Whisper.cpp Windows',
  );
  const windowsWhisperCommit = sourcePin(
    windowsWhisperPath,
    /^WINDOWS_WHISPER_COMMIT = "([a-f0-9]{40})"$/m,
    'Whisper.cpp Windows commit',
  );
  const sourceWhisper = sourcePin(
    path.join(serverDir, 'src/ltts/dictation_build.py'),
    /ggml-org\/whisper\.cpp\/archive\/refs\/tags\/(v[\d.]+)\.tar\.gz/,
    'Whisper.cpp source',
  );
  const uv = readToolchain().uv.version;
  if (!uv)
    throw new BootstrapError('The bundled uv version is absent from scripts/toolchain.json.');
  return [
    pythonPackage('uv', uv, 'Verified uv binary / desktop and bootstrap', false),
    gitPackage('CPython', 'python/cpython', 'v' + desktopPin, 'Bundled Windows Python'),
    gitPackage('CPython', 'python/cpython', 'v' + designerPin, 'Voice Designer / Windows Python'),
    {
      name: 'whisper.cpp',
      version: windowsWhisper,
      scope: 'Dictation / Windows binary',
      gated: false,
      query: { commit: windowsWhisperCommit },
    },
    gitPackage(
      'whisper.cpp',
      'ggml-org/whisper.cpp',
      sourceWhisper,
      'Dictation / native source build',
    ),
    {
      name: 'Microsoft Edge WebView2',
      version: 'Evergreen installation on the Windows host',
      scope: 'Desktop webview runtime',
      gated: false,
      coverage:
        'The installer downloads the vendor bootstrapper. Check the installed host version against the Microsoft Security Update Guide.',
    },
    {
      name: 'Microsoft Visual C++ Redistributable',
      version: 'Selected from the Windows builder',
      scope: 'Desktop CRT and OpenMP DLLs',
      gated: false,
      coverage:
        'Check the packaged desktop-runtime-manifest.json file versions against the Microsoft Security Update Guide.',
    },
    {
      name: 'CPython',
      version: readFileSync(path.join(workerDir, '.python-version'), 'utf8').trim(),
      scope: 'Chatterbox worker interpreter',
      gated: false,
      coverage:
        'uv selects a patch release at install time. Check the actual installed interpreter separately.',
    },
  ];
}

export function optionalInventory() {
  const registeredCoverage = optionalCoverage(
    readFileSync(path.join(engineDir, '..', 'optional_setup.py'), 'utf8'),
    readFileSync(path.join(engineDir, '..', 'container.py'), 'utf8'),
  );
  const packages = [
    ...designerInventory(
      readJson(path.join(engineDir, 'voice_designer_assets', 'windows-runtime.json')),
    ),
    ...cudaInventory(readFileSync(path.join(engineDir, 'kokoro_cuda_pins.py'), 'utf8')),
    ...nativeInventory(),
  ];
  return { registeredCoverage, packages };
}
