// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Audit the dependencies and pinned runtimes used to build or distribute TTSNative.
 * Scope: npm's production gate, the Python and Android Play locks, and advisory reports
 * for the separately pinned Voice Designer and native runtimes. A weekly run adds npm build tools.
 * Does NOT belong: Dependency updates or accepting risk on behalf of the maintainer.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { optionalInventory, pythonInventory, workerDir } from './lib/advisory-inventory.mjs';
import { BootstrapError, printFailure, step, warn } from './lib/log.mjs';
import { repoRoot, serverDir } from './lib/paths.mjs';
import { unresolvedAdvisories } from './lib/pillow-backport.mjs';
import { runUv } from './lib/python-env.mjs';
import { auditMobile } from './mobile/security.mjs';
import { resolveUv } from './lib/uv.mjs';

const osvBatchUrl = 'https://api.osv.dev/v1/querybatch';
const whisperCvesUrl =
  'https://services.nvd.nist.gov/rest/json/cves/2.0?keywordSearch=whisper.cpp&keywordExactMatch';
const batchSize = 100;
const severities = ['info', 'low', 'moderate', 'high', 'critical'];
const manifestFields = [
  'workspaces',
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
  'peerDependenciesMeta',
];

/** @typedef {import('./lib/advisory-inventory.mjs').InventoryEntry} InventoryEntry */
/** @typedef {import('./lib/advisory-inventory.mjs').OsvQuery} OsvQuery */
/** @typedef {{query: OsvQuery, ids: Set<string>, seen: Set<string>}} OsvLookup */

/** @param {InventoryEntry} entry */
function lookupKey(entry) {
  return JSON.stringify(entry.query);
}

/** @param {any} response */
function validOsvResponse(response) {
  return (
    response &&
    typeof response === 'object' &&
    !Array.isArray(response) &&
    Object.keys(response).every((key) => key === 'vulns' || key === 'next_page_token') &&
    (response.vulns === undefined || Array.isArray(response.vulns))
  );
}

/**
 * Share a single lookup for a public release present in several scopes or wheel variants.
 * @param {InventoryEntry[]} inventory
 * @param {(queries: (OsvQuery & {page_token?: string})[]) => Promise<any>} batch
 * @returns {Promise<(InventoryEntry & {advisories: string[] | null})[]>}
 */
export async function queryInventory(inventory, batch) {
  const keys = /** @type {Map<string, OsvLookup>} */ (new Map());
  for (const entry of inventory) {
    if (entry.query)
      keys.set(lookupKey(entry), { query: entry.query, ids: new Set(), seen: new Set() });
  }
  const lookups = [...keys.values()];
  for (let offset = 0; offset < lookups.length; offset += batchSize) {
    /** @type {{item: OsvLookup, page?: string}[]} */
    let pending = lookups
      .slice(offset, offset + batchSize)
      .map((item) => ({ item, page: undefined }));
    while (pending.length) {
      const result = await batch(
        pending.map(({ item, page }) => (page ? { ...item.query, page_token: page } : item.query)),
      );
      if (!Array.isArray(result?.results) || result.results.length !== pending.length) {
        throw new BootstrapError('OSV returned an incomplete advisory batch.');
      }
      pending = pending.flatMap(({ item }, index) => {
        const response = result.results[index];
        if (!validOsvResponse(response)) {
          throw new BootstrapError('OSV returned an invalid package result.');
        }
        for (const advisory of response.vulns ?? []) {
          if (typeof advisory?.id !== 'string' || !advisory.id) {
            throw new BootstrapError('OSV returned an advisory without an ID.');
          }
          item.ids.add(advisory.id);
        }
        const page = response.next_page_token;
        if (page === undefined) return [];
        if (typeof page !== 'string' || !page || item.seen.has(page)) {
          throw new BootstrapError('OSV returned an invalid pagination token.');
        }
        item.seen.add(page);
        return [{ item, page }];
      });
    }
  }
  return inventory.map((entry) => {
    if (!entry.query) return { ...entry, advisories: null };
    const match = keys.get(lookupKey(entry));
    if (!match) throw new BootstrapError('Missing OSV lookup for ' + entry.name);
    return { ...entry, advisories: [...match.ids].sort((a, b) => a.localeCompare(b)) };
  });
}

/** @param {string} url @param {RequestInit} [options] */
async function fetchJson(url, options) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, { ...options, signal: AbortSignal.timeout(30_000) });
      if (response.ok) return await response.json();
      if (response.status !== 429 && response.status < 500) {
        throw new BootstrapError('Advisory feed request failed: ' + response.status + ' ' + url);
      }
      throw new Error('HTTP ' + response.status);
    } catch (error) {
      if (error instanceof BootstrapError) throw error;
      if (attempt === 2)
        throw new BootstrapError('Could not read advisory feed: ' + url, [String(error)]);
      await setTimeout(1500 * (attempt + 1));
    }
  }
}

async function queryWhisperCandidates() {
  const result =
    /** @type {{vulnerabilities?: {cve?: {id?: string, vulnStatus?: string}}[], totalResults?: number}} */ (
      await fetchJson(whisperCvesUrl)
    );
  if (
    !Array.isArray(result?.vulnerabilities) ||
    result.totalResults !== result.vulnerabilities.length
  ) {
    throw new BootstrapError('NVD returned an incomplete Whisper.cpp advisory list.');
  }
  return result.vulnerabilities.flatMap(
    (/** @type {{cve?: {id?: string, vulnStatus?: string}}} */ row) => {
      const cve = row.cve;
      if (typeof cve?.id !== 'string' || typeof cve.vulnStatus !== 'string') {
        throw new BootstrapError('NVD returned an invalid Whisper.cpp advisory.');
      }
      return cve.vulnStatus === 'Rejected' ? [] : [cve.id];
    },
  );
}

/** @param {any} item */
function validNpmFinding(item) {
  return (
    typeof item?.name === 'string' &&
    typeof item.range === 'string' &&
    Array.isArray(item.nodes) &&
    severities.includes(item.severity)
  );
}

/** @param {any} data */
function validNpmInventory(data) {
  const counts = data?.metadata?.vulnerabilities;
  const rows = data?.vulnerabilities;
  if (!rows || typeof rows !== 'object' || Array.isArray(rows) || !counts) return false;
  const countsBySeverity = new Map(severities.map((severity) => [severity, 0]));
  for (const item of Object.values(rows)) {
    if (!validNpmFinding(item)) return false;
    countsBySeverity.set(item.severity, (countsBySeverity.get(item.severity) ?? 0) + 1);
  }
  return (
    counts.total === Object.keys(rows).length &&
    severities.every((severity) => counts[severity] === countsBySeverity.get(severity))
  );
}

/** @param {string} output @param {number} exitCode @param {boolean} weekly */
export function readNpmReport(output, exitCode, weekly) {
  const data = JSON.parse(output);
  if (
    data?.auditReportVersion !== 2 ||
    data.error ||
    !Number.isInteger(data.metadata?.dependencies?.total) ||
    data.metadata.dependencies.total < 1 ||
    !validNpmInventory(data) ||
    (exitCode === 1 &&
      (weekly || data.metadata.vulnerabilities.high + data.metadata.vulnerabilities.critical === 0))
  ) {
    throw new BootstrapError('npm did not return a complete advisory report.');
  }
  return data;
}

/** @param {string[]} args */
function runNpm(args) {
  const cli = process.env.npm_execpath;
  if (!cli) throw new BootstrapError('Run the advisory audit with npm run security.');
  return spawnSync(process.execPath, [cli, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
    windowsHide: true,
  });
}

/** @param {Record<string, unknown>} locked @param {Record<string, unknown>} manifest @param {string} workspace */
export function verifyNpmManifest(locked, manifest, workspace) {
  if (!locked || typeof locked !== 'object' || Array.isArray(locked)) {
    throw new BootstrapError(`The npm lock inventory is malformed for ${workspace || 'the root'}.`);
  }
  for (const field of manifestFields) {
    if (!isDeepStrictEqual(locked[field] ?? {}, manifest[field] ?? {})) {
      throw new BootstrapError(`The npm lock is stale for ${workspace || 'the root'} (${field}).`);
    }
  }
}

function verifyNpmLock() {
  const pinsByPath = JSON.parse(
    readFileSync(path.join(repoRoot, 'package-lock.json'), 'utf8'),
  ).packages;
  if (!pinsByPath?.['']) throw new BootstrapError('The npm lock is missing its root inventory.');
  for (const [workspace, pins] of Object.entries(pinsByPath)) {
    if (workspace.split('/').includes('node_modules')) continue;
    const manifest = JSON.parse(
      readFileSync(path.join(repoRoot, workspace, 'package.json'), 'utf8'),
    );
    verifyNpmManifest(/** @type {Record<string, unknown>} */ (pins), manifest, workspace);
  }
  const lock = runNpm(['ls', '--package-lock-only', '--all', '--json', '--offline']);
  const graph = !lock.error && lock.stdout ? JSON.parse(lock.stdout) : null;
  if (lock.status !== 0 || !graph?.dependencies || graph.problems?.length) {
    throw new BootstrapError(
      'npm could not verify the dependency lock against the workspace.',
      (graph?.problems ?? [lock.stderr]).slice(0, 8),
    );
  }
}

/** @param {boolean} weekly */
function auditNpm(weekly) {
  verifyNpmLock();
  const mode = weekly
    ? ['--include=dev', '--audit-level=none']
    : ['--omit=dev', '--audit-level=high'];
  const result = runNpm([
    'audit',
    '--json',
    '--package-lock=true',
    '--offline=false',
    '--prefer-offline=false',
    '--workspaces=true',
    '--include-workspace-root=true',
    '--include=optional',
    '--include=peer',
    ...mode,
  ]);
  if (result.error || result.status === null || result.status > 1) {
    throw new BootstrapError('npm could not complete its advisory query.', [result.stderr ?? '']);
  }
  const data = readNpmReport(result.stdout, result.status, weekly);
  return {
    scope: weekly ? 'All npm dependencies, including build tools' : 'Production npm dependencies',
    gated: !weekly,
    threshold: weekly ? null : 'high',
    ...data,
  };
}

/** @param {string | undefined} file @param {unknown} evidence */
function writeEvidence(file, evidence) {
  if (!file) return;
  const output = path.resolve(repoRoot, file);
  mkdirSync(path.dirname(output), { recursive: true });
  writeFileSync(output, JSON.stringify(evidence, null, 2) + '\n');
}

/** @param {InventoryEntry & {advisories: string[] | null}} entry */
export function blocksRelease(entry) {
  return entry.gated && (entry.advisories === null || unresolvedAdvisories(entry).length > 0);
}

async function main() {
  const { values } = parseArgs({
    options: { weekly: { type: 'boolean' }, evidence: { type: 'string' } },
  });
  const weekly = values.weekly === true;
  const generatedAt = new Date().toISOString();
  writeEvidence(values.evidence, { generatedAt, status: 'incomplete' });
  const mobilePackages = auditMobile();
  const { registeredCoverage, packages: optionalPackages } = optionalInventory();
  const uv = await resolveUv({ allowDownload: false });
  const exportArgs = [
    'export',
    '--locked',
    '--no-dev',
    '--no-emit-project',
    '--format',
    'cyclonedx1.5',
    '--quiet',
  ];
  const locks = [
    { cwd: serverDir, scope: 'Server Python', args: [] },
    ...['cpu', 'cuda'].map((extra) => ({
      cwd: workerDir,
      scope: 'Chatterbox / ' + extra.toUpperCase(),
      args: ['--extra', extra],
    })),
  ];
  const inventory = locks.flatMap(({ cwd, scope, args }) => {
    const result = runUv(uv, [...exportArgs, ...args], { cwd, quiet: true });
    if (result.status !== 0)
      throw new BootstrapError(scope + ' lock export failed.', [result.stderr]);
    return pythonInventory(JSON.parse(result.stdout), scope);
  });
  inventory.push(...mobilePackages, ...optionalPackages);

  step('Querying npm, Python and Play locks, optional manifests, and pinned runtimes…');
  const npm = auditNpm(weekly);
  const [packages, whisperCandidates] = await Promise.all([
    queryInventory(inventory, (queries) =>
      fetchJson(osvBatchUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ queries }),
      }),
    ),
    queryWhisperCandidates(),
  ]);

  writeEvidence(values.evidence, {
    generatedAt,
    status: 'complete',
    npm,
    packages,
    registeredCoverage,
    nativeAdvisoryCandidates: {
      'whisper.cpp': {
        match: 'Exact product-name keyword; verify version applicability separately.',
        advisories: whisperCandidates,
      },
    },
    sources: { packageAdvisories: osvBatchUrl, whisperCandidateAdvisories: whisperCvesUrl },
  });
  const npmFindings = Object.values(npm.vulnerabilities ?? {});
  for (const item of npmFindings) {
    warn(
      'npm ' +
        item.name +
        ' (' +
        item.severity +
        '): ' +
        item.range +
        ' in ' +
        item.nodes.join(', '),
    );
  }
  for (const entry of packages) {
    if (entry.coverage) warn(entry.scope + ': ' + entry.coverage);
    const unresolved = unresolvedAdvisories(entry);
    if (entry.verifiedBackport && entry.advisories?.includes(entry.verifiedBackport.advisory)) {
      step(
        `${entry.scope} Pillow ${entry.version}: verified backport for ${entry.verifiedBackport.advisory}.`,
      );
    }
    if (!unresolved.length) continue;
    const sourceMarker = entry.marker ? ' [' + entry.marker + ']' : '';
    warn(
      entry.scope +
        ' ' +
        entry.name +
        ' ' +
        entry.version +
        sourceMarker +
        ': ' +
        unresolved.join(', '),
    );
  }
  for (const id of whisperCandidates) {
    warn(
      'Whisper.cpp NVD candidate (review against the pinned runtime): https://nvd.nist.gov/vuln/detail/' +
        id,
    );
  }
  const counts = npm.metadata.vulnerabilities;
  if (packages.some(blocksRelease) || (!weekly && counts.high + counts.critical > 0)) {
    throw new BootstrapError(
      'The npm, Python or Android Play advisory gate failed. Review the findings above.',
    );
  }
  step(
    'Audited ' + packages.filter((entry) => entry.query).length + ' package and runtime entries.',
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main();
  } catch (error) {
    printFailure(error);
    process.exitCode = 1;
  }
}
