// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Start an isolated, production-style server for Playwright end-to-end tests.
 * Scope: Serves the built web UI and API from one process on a given port, with a fresh throwaway
 *   data directory (.e2e-data/<port>-<run>) and either the real installed models or none at all
 *   (`--no-models`, to test the "model not installed" experience). Stops its process tree on exit.
 * Does NOT belong: Building the UI (npm run build runs first) or the tests themselves.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { color, printFailure } from './lib/log.mjs';
import { repoRoot, serverDir, webDir } from './lib/paths.mjs';
import { exitWithChild, startManaged } from './lib/processes.mjs';
import { resolveUv, uvEnv } from './lib/uv.mjs';

const args = process.argv.slice(2);
const portFlag = args.indexOf('--port');
const port = portFlag === -1 ? 8799 : Number(args[portFlag + 1]);
const withoutModels = args.includes('--no-models');

async function main() {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error('--port must be a port from 1024 to 65535.');
  }
  const runId = process.env.LTTS_E2E_RUN_ID ?? randomUUID().replaceAll('-', '');
  if (!/^[a-f0-9]{32}$/.test(runId)) throw new Error('Invalid E2E run identifier.');
  const uv = await resolveUv({ allowDownload: false });
  const testData = path.join(repoRoot, '.e2e-data');
  mkdirSync(testData, { recursive: true });
  const dataDir = path.join(testData, `${port}-${runId}`);
  mkdirSync(dataDir);
  const env = {
    ...uvEnv(),
    LTTS_ENV: 'production',
    LTTS_DATA_DIR: dataDir,
    LTTS_MANUSCRIPT_BACKUP_DIR: path.join(os.tmpdir(), `ltts-${port}-${runId}-manuscript-backups`),
    LTTS_MODELS_DIR: withoutModels
      ? path.join(dataDir, 'no-models')
      : path.join(repoRoot, 'data', 'models'),
    LTTS_ENGINES_DIR: withoutModels
      ? path.join(dataDir, 'no-engines')
      : path.join(repoRoot, 'data', 'engines'),
    LTTS_UV_BIN: uv,
    LTTS_AGENT_DISCOVERY_DIR: path.join(dataDir, 'agent-discovery'),
    LTTS_AGENT_SOURCE_ROOT: repoRoot,
    LTTS_AGENT_UI_URL: `http://127.0.0.1:${port}`,
  };
  const server = startManaged({
    name: 'e2e',
    label: color.dim(`[e2e:${port}]`),
    command: uv,
    args: [
      'run',
      '--frozen',
      '--project',
      serverDir,
      'ltts',
      'serve',
      '--port',
      String(port),
      '--static',
      path.join(webDir, 'dist'),
    ],
    cwd: repoRoot,
    env,
  });
  exitWithChild(server);
}

try {
  await main();
} catch (error) {
  printFailure(error);
  process.exit(1);
}
