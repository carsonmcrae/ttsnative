// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Choose server test platforms for a PR without changing coverage or release checks.
 * Scope: Only known presentation, website and documentation paths can use Linux alone.
 * Does NOT belong: Deciding which Windows installer trials a release needs.
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const all = ['ubuntu-24.04', 'ubuntu-24.04-arm', 'windows-2025', 'macos-15'];
const presentation =
  /^(?:apps\/web\/(?:src|public)\/|apps\/mobile\/(?:src|tests)\/|tests\/(?:e2e|visual)\/|site\/|scripts\/site\/|docs\/|\.changes\/|(?:README|CONTRIBUTING|CHANGELOG)\.md$)/;

/** Compare the checked-out merge result to the exact base. Include both sides of renames.
 * @param {string} base
 */
function changedPaths(base) {
  return execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', base, 'HEAD', '--'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

/**
 * @param {string|undefined} event
 * @param {string|undefined} base
 * @param {typeof changedPaths} [read]
 */
export function serverPlatforms(event, base, read = changedPaths) {
  if (event !== 'pull_request' || !base || !/^[0-9a-f]{40}$/.test(base)) return all;
  try {
    const diff = read(base);
    if (!diff.endsWith('\0')) return all;
    const files = diff.slice(0, -1).split('\0');
    if (files.every((file) => presentation.test(file))) return ['ubuntu-24.04'];
  } catch {
    // A missing base, incomplete history or oversized diff needs the entire matrix.
  }
  return all;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const platforms = serverPlatforms(process.env.GITHUB_EVENT_NAME, process.env.BASE);
  console.log('platforms=' + JSON.stringify(platforms));
}
