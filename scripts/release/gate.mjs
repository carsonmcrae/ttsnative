// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: `npm run release:gate -- <X.Y.Z> [--commit <sha>]` — is this exact commit ready to ship?
 * Scope: Runs the in-repository checks (version files; change files, their surfaces and the notes),
 *   asks GitHub (`gh`) which workflows passed on the commit and whether the previous release is
 *   published from its release commit, reads the version's acceptance checklist and any SonarQube
 *   evidence under docs/readiness/X.Y.Z/ (and the previous gated version's checks after publishing),
 *   prints every requirement with its evidence and fails if a required one is unmet (SonarQube is
 *   optional: shown, never required). release.yml runs it before promoting the certified packages. Versions before 2.2.0
 *   predate the gate.
 * Does NOT belong: The judgements themselves (lib/gate.mjs) or recording SonarQube's result
 *   (sonar-evidence.mjs).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import {
  GATED_FROM,
  acceptanceVerdicts,
  isGated,
  previousAcceptanceVerdict,
  previousReleaseVerdict,
  qualityVerdict,
  readinessDir,
  unmet,
  workflowVerdicts,
} from '../lib/gate.mjs';
import { git } from '../lib/git.mjs';
import { color, ok } from '../lib/log.mjs';
import { repoRoot } from '../lib/paths.mjs';
import { readReleases } from '../lib/releases.mjs';
import { compareVersions } from '../lib/semver.mjs';
import { dataPreservationVerdict } from './data-preservation.mjs';
import { directSourceDigest, latestStorePackage, storeCatalogUrl } from './published-windows.mjs';

const version = (process.argv[2] ?? '').replace(/^v/, '');
const commitIndex = process.argv.indexOf('--commit');
// The full id: GitHub only matches workflow runs on it.
const commit =
  git([
    'rev-parse',
    '--verify',
    `${(commitIndex >= 0 && process.argv[commitIndex + 1]) || 'HEAD'}^{commit}`,
  ]) ?? '';
const repo = process.env.GITHUB_REPOSITORY || 'carsonmcrae/ttsnative';

/** @param {string} file */
const read = (file) =>
  existsSync(path.join(repoRoot, file)) ? readFileSync(path.join(repoRoot, file), 'utf8') : null;

/** @param {string} item @param {string} script */
function scriptVerdict(item, script) {
  const result = spawnSync(process.execPath, [path.join(repoRoot, 'scripts', script)], {
    encoding: 'utf8',
  });
  const lines = `${result.stdout}${result.stderr}`.trim().split('\n');
  // The script's own last line, without its colour codes and mark.
  const last = stripVTControlCharacters(lines.at(-1) ?? '').replace(/^[✓✗]\s*/, '');
  return { item, ok: result.status === 0, detail: last };
}

function workflowRuns() {
  const out = execFileSync(
    'gh',
    [
      'api',
      '-X',
      'GET',
      `repos/${repo}/actions/runs`,
      // As fields: an "&" inside one argument doesn't survive the trip to gh on Windows.
      '-f',
      `head_sha=${commit}`,
      '-f',
      'per_page=100',
      '--jq',
      '[.workflow_runs[] | {name, status, conclusion, created_at}]',
    ],
    { encoding: 'utf8' },
  );
  return JSON.parse(out);
}

/**
 * An answer from GitHub's API as JSON, or null when GitHub has none (a release or file that doesn't
 * exist answers 404).
 * @param {string} endpoint @param {string[]} [fields]
 */
function gitHub(endpoint, fields = []) {
  const result = spawnSync(
    'gh',
    ['api', '-X', 'GET', endpoint, ...fields.flatMap((f) => ['-f', f])],
    {
      encoding: 'utf8',
    },
  );
  return result.status === 0 ? JSON.parse(result.stdout) : null;
}

/** The newest released version before this one in the release history, or null. */
function previousVersion() {
  // The history is sorted newest first, so the first earlier release is the previous one.
  const previous = readReleases().releases.find(
    (release) => !release.draft && compareVersions(release.version, version) < 0,
  );
  return previous?.version ?? null;
}

/** The previous release on GitHub and what its tag's commit holds (version files, pending changes). */
function previousRelease() {
  const previous = previousVersion();
  if (!previous) return previousReleaseVerdict(null, null, null);
  const tag = `v${previous}`;
  const release = gitHub(`repos/${repo}/releases/tags/${tag}`);
  const manifest = gitHub(`repos/${repo}/contents/package.json`, [`ref=${tag}`]);
  const changes = gitHub(`repos/${repo}/contents/.changes`, [`ref=${tag}`]);
  const tagged = manifest
    ? {
        version:
          JSON.parse(Buffer.from(manifest.content, 'base64').toString('utf8')).version ?? null,
        pending: (changes ?? []).filter(
          (/** @type {{ name: string }} */ file) => file.name !== 'README.md',
        ).length,
      }
    : null;
  return previousReleaseVerdict(
    previous,
    release ? { draft: Boolean(release.draft) } : null,
    tagged,
  );
}

/** The newest gated version before this one that has readiness records, with its acceptance list. */
function previousGated() {
  const dir = path.join(repoRoot, 'docs', 'readiness');
  const earlier = (existsSync(dir) ? readdirSync(dir) : [])
    .filter((name) => /^\d+\.\d+\.\d+$/.test(name) && isGated(name))
    .filter((name) => compareVersions(name, version) < 0)
    .sort(compareVersions);
  const previous = earlier.at(-1);
  return previous
    ? { version: previous, text: read(`${readinessDir(previous)}/acceptance.md`) }
    : null;
}

/** Read evidence at the commit being gated so working-copy files cannot satisfy publication.
 * @param {string} relative
 * @returns {Buffer | null}
 */
function committedEvidence(relative) {
  const result = spawnSync(
    process.platform === 'win32' ? 'git.exe' : 'git',
    ['show', commit + ':' + relative],
    { cwd: repoRoot, maxBuffer: 4 * 1024 * 1024 },
  );
  return result.status === 0 ? result.stdout : null;
}

/** Compare committed observations to each channel immediately before publication.
 * @param {string|null} previous @returns {Promise<import('./published-windows.mjs').PublishedPackages|null>}
 */
async function publishedWindows(previous) {
  if (!previous) return null;
  try {
    const latest = gitHub('repos/carsonmcrae/ttsnative/releases/latest');
    if (latest?.tag_name !== 'v' + previous) return null;
    /** @type {Record<string,string>} */
    const installers = {};
    for (const version of new Set([previous, '2.1.0', '2.2.0'])) {
      const release =
        version === previous
          ? latest
          : gitHub('repos/carsonmcrae/ttsnative/releases/tags/v' + version);
      const sha = directSourceDigest(release, version);
      if (!sha) return null;
      installers[version] = sha;
    }
    const response = await fetch(storeCatalogUrl, {
      signal: AbortSignal.timeout(20000),
      redirect: 'error',
    });
    const store = response.ok ? latestStorePackage(await response.json()) : null;
    return store ? { latestDirect: previous, installers, store } : null;
  } catch {
    return null;
  }
}

/** @param {string} dir */
async function dataPreservation(dir) {
  const report = committedEvidence(dir + '/data-preservation.json');
  const previous = previousVersion();
  return dataPreservationVerdict({
    version,
    previous,
    published: report ? await publishedWindows(previous) : null,
    reportText: report?.toString('utf8') ?? null,
    candidateMatches(candidate) {
      if (git(['merge-base', '--is-ancestor', candidate, commit]) === null) return false;
      const changed = git(['diff', '--name-only', '--no-renames', candidate, commit]);
      return (
        changed !== null &&
        changed
          .split('\n')
          .filter(Boolean)
          .every((file) => file.startsWith(dir + '/'))
      );
    },
    readEvidence: (name) => committedEvidence(dir + '/' + name),
  });
}

async function main() {
  if (!/^\d+\.\d+\.\d+$/.test(version) || !/^[0-9a-f]{40}$/.test(commit)) {
    console.error('Usage: npm run release:gate -- <X.Y.Z> [--commit <sha>]');
    process.exit(2);
  }
  if (!isGated(version)) {
    ok(`${version} predates the release-readiness gate (from ${GATED_FROM})`);
    return;
  }
  const dir = readinessDir(version);
  const quality = read(`${dir}/quality.json`);
  const evidence = quality ? JSON.parse(quality) : null;
  const changedSince = evidence
    ? (git(['diff', '--name-only', evidence.commit, commit]) ?? '').split('\n').filter(Boolean)
    : [];
  /** @type {import('../lib/gate.mjs').Verdict[]} */
  const verdicts = [
    scriptVerdict('Version files agree', 'check-version.mjs'),
    scriptVerdict('Change files, their surfaces and the notes are valid', 'check-changes.mjs'),
    ...workflowVerdicts(workflowRuns()),
    qualityVerdict(evidence, changedSince, version),
    previousRelease(),
    previousAcceptanceVerdict(previousGated()),
    ...acceptanceVerdicts(read(`${dir}/acceptance.md`), version),
    ...(compareVersions(version, '2.4.0') > 0 ? [await dataPreservation(dir)] : []),
  ];
  console.log(`Release-readiness gate for ${version} at ${commit.slice(0, 7)}:`);
  for (const verdict of verdicts) {
    let mark = color.red('✗');
    if (verdict.ok) mark = color.green('✓');
    else if (verdict.optional) mark = color.yellow('!');
    console.log(`${mark} ${verdict.item}: ${verdict.detail}`);
  }
  const failed = unmet(verdicts).length;
  if (failed) {
    console.error(
      `${failed} requirement(s) unmet; see docs/guides/release-process.md, "Readiness gate".`,
    );
    process.exit(1);
  }
  ok(`${version} at ${commit.slice(0, 7)} passed the release-readiness gate`);
}

await main();
