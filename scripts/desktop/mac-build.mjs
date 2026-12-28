// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Build the Apple Silicon developer preview of the shared desktop app.
 * Scope: Bundle the same web UI, local server, models and notices, preserving relocatable Python
 *   links. Ad hoc signing is only for local testing. CI can launch the finished app with --smoke.
 * Does NOT belong: Distribution credentials, App Store submission or Windows packaging.
 */
import { execFileSync } from 'node:child_process';
import {
  accessSync,
  constants,
  cpSync,
  existsSync,
  readdirSync,
  readlinkSync,
  realpathSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildVersion } from '../lib/build-version.mjs';
import { repoRoot } from '../lib/paths.mjs';
import { smokeMac } from './mac-smoke.mjs';

/** @param {string} platform @param {string} arch @param {NodeJS.ProcessEnv} env */
export function previewOnly(platform, arch, env) {
  if (platform !== 'darwin' || arch !== 'arm64') {
    throw new Error('Build the desktop preview on an Apple Silicon Mac with ARM64 Node.');
  }
  if (
    Object.keys(env).some(
      (key) =>
        /^(APPLE_|TAURI_SIGNING_|TAURI_CONFIG$|TTSNATIVE_(TEST_HOOKS|TAURI_CONFIG)$)/.test(key) &&
        env[key],
    )
  ) {
    throw new Error(
      'Build the preview without external signing, test hooks or configuration overrides.',
    );
  }
}

/** Tauri's resource copying can expand links or point back to the build machine. Keep only
 * relative links which still resolve inside the staged runtime.
 * @param {string} source @param {string} destination */
export function copyRuntime(source, destination) {
  if (existsSync(destination)) throw new Error('Expected a fresh macOS app bundle.');
  const base = realpathSync(source);
  for (const entry of readdirSync(base, { withFileTypes: true, recursive: true })) {
    if (!entry.isSymbolicLink()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const relative = path.relative(base, realpathSync(file));
    if (
      path.isAbsolute(readlinkSync(file)) ||
      path.isAbsolute(relative) ||
      relative === '..' ||
      relative.startsWith('..' + path.sep)
    ) {
      throw new Error('A runtime link points outside the app or uses an absolute path.');
    }
  }
  cpSync(base, destination, {
    recursive: true,
    verbatimSymlinks: true,
    force: false,
    errorOnExist: true,
  });
}

async function main() {
  previewOnly(process.platform, process.arch, process.env);
  const npm = process.env.npm_execpath;
  if (!npm) throw new Error('Run npm run desktop:mac.');
  const version = buildVersion();
  const desktop = path.join(repoRoot, 'apps', 'desktop');
  const target = path.join(desktop, 'src-tauri', 'target');
  const env = { ...process.env, TTSNATIVE_BUILD_VERSION: version, CARGO_TARGET_DIR: target };
  /** @param {string[]} args @param {string} [cwd] */
  function node(args, cwd = repoRoot) {
    execFileSync(process.execPath, args, { stdio: 'inherit', cwd, env });
  }
  node([npm, 'run', 'build', '--workspace', '@ltts/web']);
  node(['scripts/desktop/build-runtime.mjs', '--mac-preview']);
  node(['scripts/desktop/notices.mjs', version, '--mac-preview']);
  node(
    [
      path.join(repoRoot, 'node_modules', '@tauri-apps', 'cli', 'tauri.js'),
      'build',
      '--ci',
      '--bundles',
      'app',
      '--features',
      'store',
      '--config',
      JSON.stringify({ version }),
      '--',
      '--locked',
    ],
    desktop,
  );
  const bundle = path.join(target, 'release', 'bundle', 'macos', 'TTSNative.app');
  const runtime = path.join(bundle, 'Contents', 'Resources', 'runtime');
  copyRuntime(path.join(desktop, 'runtime'), runtime);
  for (const file of ['python/bin/python3.12', 'uv/uv'])
    accessSync(path.join(runtime, file), constants.X_OK);
  // Adding the runtime changes the sealed resources. Re-sign the outer app, preserving the
  // original signatures on the separately built interpreter and extension modules.
  const sign = '/usr/bin/codesign';
  execFileSync(
    sign,
    ['--force', '--sign', '-', '--options', 'runtime', '--timestamp=none', bundle],
    { stdio: 'inherit' },
  );
  execFileSync(sign, ['--verify', '--strict', bundle], { stdio: 'inherit' });
  console.log('Apple Silicon developer preview built at', bundle);
  if (process.argv.includes('--smoke')) await smokeMac(bundle, version);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
