// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Check a packaged Apple Silicon preview on a clean hosted runner.
 * Scope: Launch the real shell, identify its own loopback child before any write, exercise the
 *   desktop journey, verify shutdown and check the synthetic library after a restart.
 * Does NOT belong: Running against a developer's library or uploading an app to a store.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { check, checkReadingCopy, journey } from './app-journey.mjs';

const origin = 'http://127.0.0.1:8770';

function listener() {
  const result = spawnSync('/usr/sbin/lsof', ['-nP', '-t', '-iTCP:8770', '-sTCP:LISTEN'], {
    encoding: 'utf8',
  });
  if (result.error) throw result.error;
  if (result.status === 1 && !result.stdout && !result.stderr) return '';
  if (result.status !== 0 || !/^\d+$/.test(result.stdout.trim())) {
    throw new Error('Could not identify one local listener.');
  }
  return result.stdout.trim();
}

/** @param {number} pid @param {string} child */
function requireChild(pid, child) {
  if (
    !/^\d+$/.test(child) ||
    execFileSync('/bin/ps', ['-p', child, '-o', 'ppid='], { encoding: 'utf8' }).trim() !==
      String(pid)
  ) {
    throw new Error('Refusing to write to a server outside the preview.');
  }
}

/** @template T @param {string} executable @param {() => Promise<T>} exercise */
async function launch(executable, exercise) {
  if (listener()) throw new Error('Port 8770 is already in use.');
  const app = spawn(executable, [], { cwd: tmpdir(), stdio: 'inherit' });
  await new Promise((resolve, reject) => {
    app.once('spawn', resolve);
    app.once('error', reject);
  });
  try {
    const deadline = Date.now() + 120_000;
    while (app.pid && app.exitCode === null && Date.now() < deadline) {
      const child = listener();
      if (child) {
        requireChild(app.pid, child);
        const health = await fetch(origin + '/api/health', {
          signal: AbortSignal.timeout(5000),
        }).catch(() => null);
        if (health?.ok) {
          requireChild(app.pid, listener());
          return await exercise();
        }
      }
      await sleep(750);
    }
    throw new Error('The bundled server did not become healthy.');
  } finally {
    // An abrupt shell exit must also close the server via its stdin.
    if (app.exitCode === null) app.kill('SIGTERM');
    const deadline = Date.now() + 30_000;
    while (
      Date.now() < deadline &&
      ((app.exitCode === null && app.signalCode === null) || listener())
    )
      await sleep(500);
    check(
      (app.exitCode !== null || app.signalCode !== null) && !listener(),
      'closing the Mac app stops its bundled server',
    );
  }
}

/** @param {string} bundle @param {string} version */
export async function smokeMac(bundle, version) {
  const id = 'com.ttsnative.desktop.macpreview';
  const data = path.join(homedir(), 'Library', 'Application Support', id);
  const actualId = execFileSync(
    '/usr/bin/plutil',
    [
      '-extract',
      'CFBundleIdentifier',
      'raw',
      '-o',
      '-',
      path.join(bundle, 'Contents', 'Info.plist'),
    ],
    { encoding: 'utf8' },
  ).trim();
  if (
    process.env.GITHUB_ACTIONS !== 'true' ||
    process.env.PREVIEW_RUNNER !== 'github-hosted' ||
    actualId !== id ||
    existsSync(data)
  ) {
    throw new Error(
      'The Mac smoke test requires a clean GitHub-hosted runner and preview identifier.',
    );
  }
  const executable = path.join(bundle, 'Contents', 'MacOS', 'TTSNative');
  try {
    const documentId = await launch(executable, async () => {
      // A responsive HTTP server alone would also pass behind a blank or stalled WKWebView.
      const log = path.join(data, 'logs', 'desktop.log');
      const end = Date.now() + 30_000;
      const connected = () =>
        existsSync(log) && readFileSync(log, 'utf8').includes('macOS reader connected');
      while (Date.now() < end && !connected()) await sleep(500);
      check(connected(), 'the mounted Mac reader reached the native desktop bridge');
      return journey(origin, version);
    });
    await launch(executable, async () => {
      const response = await fetch(origin + '/api/documents');
      check(
        response.ok && JSON.stringify(await response.json()).includes(documentId),
        'the Mac preview retains the library across launches',
      );
      await checkReadingCopy(origin, documentId);
    });
  } catch (error) {
    const log = path.join(data, 'logs', 'server.log');
    if (existsSync(log)) console.error(readFileSync(log, 'utf8').slice(-4000));
    throw error;
  }
}
