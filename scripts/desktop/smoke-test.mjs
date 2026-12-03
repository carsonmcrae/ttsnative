// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Prove a built Windows installer works for someone with no developer tools.
 * Scope: Silent per-user install and registration, native Open With, window reuse, bundled real
 *   Kokoro speech and MP3 export, exact web assets, and installed-agent activation. Closing stops
 *   the server and a restart retains the library. Silent uninstall removes the app and keeps data.
 *   Usage: `node scripts/desktop/smoke-test.mjs <TTSNative-Setup-X.Y.Z.exe> <X.Y.Z>`.
 *   Run only on a disposable machine (CI): it installs and uninstalls for the current user.
 * Does NOT belong: Building (build.mjs) or the update path (update-test.mjs).
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { APP_ROUTES } from '../lib/app-routes.mjs';
import { verifyBundledCppRuntime } from './cpp-runtime.mjs';
import { describe, leftoverProcesses } from './processes.mjs';
import { installedAgentJourney } from './agent-test.mjs';
import { repoRoot } from '../lib/paths.mjs';

const [installer = '', version = '', runtimeInventory = ''] = process.argv.slice(2);
const local = process.env.LOCALAPPDATA ?? '';
const installDir = path.join(local, 'TTSNative');
const dataDir = path.join(local, 'com.ttsnative.desktop', 'data');
const POWERSHELL = path.join(
  process.env.SystemRoot ?? 'C:/Windows',
  'System32',
  'WindowsPowerShell',
  'v1.0',
  'powershell.exe',
);
const REG = path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'reg.exe');
const HEADERS = { 'content-type': 'application/json', 'x-ltts-client': 'smoke-test' };

/** @param {boolean} condition @param {string} message */
function check(condition, message) {
  if (!condition) throw new Error(`FAILED: ${message}`);
  console.log(`✓ ${message}`);
}

/** @param {string} script */
function powershell(script) {
  return execFileSync(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8',
  }).trim();
}

/** @param {string} name */
function processCount(name) {
  return Number(powershell(`@(Get-Process -Name '${name}' -ErrorAction SilentlyContinue).Count`));
}

/** @param {number} timeoutMs @returns {Promise<string>} the server's origin */
async function waitForServer(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (let port = 8770; port < 8790; port += 1) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
          signal: AbortSignal.timeout(1500),
        });
        if (response.ok) return `http://127.0.0.1:${port}`;
      } catch {
        // not this port yet
      }
    }
    await sleep(1000);
  }
  throw new Error('FAILED: the bundled server did not answer within the time limit');
}

/** @param {string} name @param {number} timeoutMs */
async function waitUntilGone(name, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && processCount(name) > 0) await sleep(500);
  return processCount(name) === 0;
}

/** @param {string[]} files */
function launch(files = []) {
  spawn(path.join(installDir, 'TTSNative.exe'), files, { detached: true, stdio: 'ignore' }).unref();
}

/** @param {string} origin */
async function journey(origin) {
  const engines = /** @type {{ id: string, status: string }[]} */ (
    await (await fetch(`${origin}/api/engines`)).json()
  );
  check(
    engines.find((engine) => engine.id === 'kokoro')?.status === 'ready',
    'the bundled Kokoro voice is ready without a download',
  );
  const preview = await fetch(`${origin}/api/voices/kokoro:af_heart/preview`, {
    method: 'POST',
    headers: HEADERS,
    body: JSON.stringify({ text: 'Hello from the TTSNative installer test.' }),
  });
  const audio = Buffer.from(await preview.arrayBuffer());
  check(preview.ok && audio.length > 20_000, `real speech was generated (${audio.length} bytes)`);
  const document = /** @type {{ id: string }} */ (
    await (
      await fetch(`${origin}/api/documents/text`, {
        method: 'POST',
        headers: HEADERS,
        body: JSON.stringify({
          title: 'Installer test',
          text: 'This sentence is read aloud. And so is this one.',
        }),
      })
    ).json()
  );
  /** @typedef {{ id: string, status: string }} Job */
  const job = /** @type {Job} */ (
    await (
      await fetch(`${origin}/api/exports`, {
        method: 'POST',
        headers: HEADERS,
        body: JSON.stringify({
          documentId: document.id,
          voiceId: 'kokoro:af_heart',
          format: 'mp3',
        }),
      })
    ).json()
  );
  let status = job.status;
  for (
    let attempt = 0;
    attempt < 120 && !['succeeded', 'failed', 'canceled'].includes(status);
    attempt += 1
  ) {
    await sleep(1000);
    status = /** @type {Job} */ (await (await fetch(`${origin}/api/jobs/${job.id}`)).json()).status;
  }
  const mp3 = Buffer.from(
    await (await fetch(`${origin}/api/exports/${job.id}/download`)).arrayBuffer(),
  );
  check(
    status === 'succeeded' && mp3.length > 5_000,
    `an MP3 export finished (${mp3.length} bytes)`,
  );
  const page = await (await fetch(`${origin}/`)).text();
  check(page.includes('<div id="root"'), 'the reader UI is served by the bundled server');
  await servesThisBuild(origin, page, document.id);
  return document.id;
}

/** @param {Buffer | string} bytes */
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/**
 * The installed app serves exactly the web build this installer was made from (every file under
 * apps/web/dist, byte for byte) at every page of the app, and reports this build's version: the
 * Windows app and a browser on the computer get the same interface.
 * @param {string} origin @param {string} page the served start page @param {string} documentId
 */
async function servesThisBuild(origin, page, documentId) {
  const dist = path.join(repoRoot, 'apps', 'web', 'dist');
  const built = readFileSync(path.join(dist, 'index.html'), 'utf8');
  check(page === built, 'the start page is the one this installer was built with');
  // Every file, not only assets/: the music chunks, sound effects and icons are part of the build too.
  const files = readdirSync(dist, { recursive: true, encoding: 'utf8' })
    .map((file) => file.split(path.sep).join('/'))
    .filter((file) => statSync(path.join(dist, file)).isFile());
  const differ = [];
  for (const file of files) {
    const served = await fetch(`${origin}/${file.split('/').map(encodeURIComponent).join('/')}`);
    const bytes = Buffer.from(await served.arrayBuffer());
    if (!served.ok || sha256(bytes) !== sha256(readFileSync(path.join(dist, file))))
      differ.push(file);
  }
  const music = files.filter((file) => file.startsWith('music/')).length;
  const detail = differ.length ? ` (differ: ${differ.join(', ')})` : '';
  check(
    differ.length === 0,
    `all ${files.length} web files are served unchanged, ${music} of them music${detail}`,
  );
  const routes = APP_ROUTES.flatMap((page) => {
    if (page === '/help/:articleId?') return ['/help', '/help/dialogue-tags'];
    if (page === '/write/:manuscriptId?') return ['/write', `/write/${documentId}`];
    return [page.replace(':documentId', documentId)];
  });
  for (const route of ['/', ...routes]) {
    const response = await fetch(`${origin}${route}`);
    check(response.ok && (await response.text()) === built, `${route} opens the app`);
  }
  const health = /** @type {{ version: string }} */ (
    await (await fetch(`${origin}/api/health`)).json()
  );
  check(health.version === version, `the app reports version ${version}`);
}

function visibleAppWindow() {
  return powershell(
    'Get-Process -Name TTSNative | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { "$($_.Id):$($_.MainWindowHandle)" }',
  );
}

/** @typedef {{ file: string, filename: string, sentence: string }} OpenWithFixture */

/**
 * @template T
 * @param {string} label
 * @param {(fixtures: OpenWithFixture[], folder: string) => Promise<T>} run
 */
async function withOpenWithFixtures(label, run) {
  const folder = mkdtempSync(path.join(tmpdir(), 'ttsnative-open-with-'));
  const fixtures = ['First', 'Second', 'Third'].map((number) => {
    const filename = `${label} ${number} ${path.basename(folder)}.txt`;
    return {
      file: path.join(folder, filename),
      filename,
      sentence: `${number} document imported through the installed Open With path.`,
    };
  });
  try {
    for (const { file, sentence } of fixtures) writeFileSync(file, sentence, 'utf8');
    return await run(fixtures, folder);
  } finally {
    for (const { file } of fixtures) rmSync(file, { force: true });
    rmdirSync(folder);
  }
}

/** @param {string} origin @param {OpenWithFixture[]} fixtures */
async function verifyOpenedDocuments(origin, fixtures) {
  const ids = new Map();
  const deadline = Date.now() + 30_000;
  while (ids.size < fixtures.length && Date.now() < deadline) {
    const response = await fetch(`${origin}/api/documents`, {
      signal: AbortSignal.timeout(3000),
    });
    if (response.ok) {
      const documents = /** @type {{ id: string, filename: string | null }[]} */ (
        await response.json()
      );
      for (const { filename } of fixtures) {
        const document = documents.find((entry) => entry.filename === filename);
        if (document) ids.set(filename, document.id);
      }
    }
    if (ids.size < fixtures.length) await sleep(250);
  }
  check(ids.size === fixtures.length, 'Open With imports every selected text file');
  for (const { filename, sentence } of fixtures) {
    const response = await fetch(`${origin}/api/documents/${ids.get(filename)}/sections/0`, {
      signal: AbortSignal.timeout(5000),
    });
    const content = /** @type {{ segments?: { text: string }[] }} */ (await response.json());
    check(response.ok && content.segments?.[0]?.text === sentence, `Open With imports ${filename}`);
  }
}

/** Check registered arguments without opening Explorer or changing the user's default association.
 * @param {string} origin */
async function installedOpenWith(origin) {
  const association = String.raw`HKCU\Software\Classes\.txt\OpenWithProgids`;
  const installed = spawnSync(REG, ['query', association, '/v', 'TTSNative.Document']);
  check(installed.status === 0, 'the current user has an Open With registration for text files');
  const executable = path.join(installDir, 'TTSNative.exe');
  const command = powershell(
    String.raw`(Get-Item -LiteralPath 'HKCU:\Software\Classes\TTSNative.Document\shell\open\command').GetValue('')`,
  );
  check(
    command === `"${executable}" "%1"`,
    'the registered Open With command quotes the app and file',
  );

  const before = visibleAppWindow();
  check(Boolean(before), 'the running app has a window before Open With');
  await withOpenWithFixtures('Running Open With', async (fixtures, folder) => {
    const selected = fixtures.map(({ file }) => file);
    selected.splice(1, 0, path.join(folder, 'Missing.txt'));
    for (const files of [selected.slice(0, 3), selected.slice(3)]) {
      // Use the known executable. Never execute a command read from the registry.
      const invocation = spawnSync(executable, files, {
        windowsHide: true,
        stdio: 'ignore',
        timeout: 30_000,
      });
      check(invocation.status === 0, 'Open With returns from the forwarded launch');
    }
    await verifyOpenedDocuments(origin, fixtures);
    check(
      processCount('TTSNative') === 1 && visibleAppWindow() === before,
      'Open With imports into the original app process and window',
    );
  });
}

async function main() {
  check(
    existsSync(installer) && Boolean(version),
    `installer ${path.basename(installer)} for ${version}`,
  );
  const install = spawnSync(installer, ['/S'], { stdio: 'inherit' });
  check(install.status === 0, 'silent per-user install finished');
  check(existsSync(path.join(installDir, 'TTSNative.exe')), `installed to ${installDir}`);
  const runtime = path.join(installDir, 'runtime');
  if (runtimeInventory) {
    const { recordRuntime } = await import('../release/runtime-inventory.mjs');
    await recordRuntime('direct', installer, version, runtimeInventory, runtime);
  } else {
    verifyBundledCppRuntime(runtime);
  }
  console.log('✓ the installed x64 CRT and OpenMP files match their packaged SHA-256 manifest');
  check(
    existsSync(path.join(installDir, 'runtime', 'python', 'ttsnative-backend.exe')),
    'the runtime is bundled',
  );
  const key = String.raw`HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\TTSNative`;
  const registry = execFileSync(REG, ['query', key], { encoding: 'utf8' });
  check(
    registry.includes(version) && registry.includes('Carson McRae'),
    'Installed Apps shows the version and publisher',
  );

  const origin = await withOpenWithFixtures('Startup Open With', async (fixtures) => {
    launch(fixtures.map(({ file }) => file));
    const url = await waitForServer(240_000);
    await verifyOpenedDocuments(url, fixtures);
    return url;
  });
  check(true, `the app started its server at ${origin}`);
  await installedAgentJourney(version);
  const documentId = await journey(origin);
  const windows = powershell(
    'Get-Process | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { $_.ProcessName } | Sort-Object -Unique',
  ).split(/\r?\n/);
  check(windows.includes('TTSNative'), 'TTSNative has its own window');
  const title = powershell(
    '(Get-Process -Name TTSNative | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1).MainWindowTitle',
  );
  check(title === 'TTSNative', `the window is titled "${title}"`);
  check(
    !windows.some((name) => /^(ttsnative-backend|python|conhost|uv|cmd)$/i.test(name)),
    `no console windows (${windows.join(', ')})`,
  );
  launch();
  await sleep(5000);
  check(
    processCount('TTSNative') === 1 && processCount('ttsnative-backend') >= 1,
    'a second launch reuses the running app',
  );
  await installedOpenWith(origin);

  powershell('Get-Process -Name TTSNative | ForEach-Object { [void]$_.CloseMainWindow() }');
  check(await waitUntilGone('TTSNative', 30_000), 'closing the window quits the app');
  check(await waitUntilGone('ttsnative-backend', 20_000), 'the server stopped with the app');
  // Nothing else either: the web view, uv, a voice-cloning worker, anything run from the app's folders.
  const leftovers = await leftoverProcesses();
  const detail = leftovers.length ? `: ${describe(leftovers)}` : '';
  check(leftovers.length === 0, `nothing of TTSNative is left running${detail}`);

  launch();
  const again = await waitForServer(120_000);
  const documents = await (await fetch(`${again}/api/documents`)).json();
  check(
    JSON.stringify(documents).includes(documentId),
    'the document is still there after a restart',
  );
  powershell('Get-Process -Name TTSNative | ForEach-Object { [void]$_.CloseMainWindow() }');
  await waitUntilGone('ttsnative-backend', 30_000);

  const uninstall = spawnSync(path.join(installDir, 'uninstall.exe'), ['/S'], { stdio: 'inherit' });
  check(uninstall.status === 0, 'silent uninstall finished');
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline && existsSync(path.join(installDir, 'TTSNative.exe')))
    await sleep(500);
  check(!existsSync(path.join(installDir, 'TTSNative.exe')), 'the app was removed');
  check(existsSync(path.join(dataDir, 'ltts.sqlite3')), `your data was kept (${dataDir})`);
  // The uninstaller finishes in the background (it runs from a temporary copy of itself).
  const listed = () => spawnSync(REG, ['query', key]).status === 0;
  while (Date.now() < deadline + 30_000 && listed()) await sleep(500);
  check(!listed(), 'Installed Apps no longer lists TTSNative');
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
