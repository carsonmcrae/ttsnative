// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Decide whether a smaller installed Windows trial is available.
 * Scope: Previous published history, release-only version edits and a bounded UI diff.
 * Does NOT belong: Approving a scope, running installers or validating trial results.
 */
import { fileAt, git } from '../lib/git.mjs';
import { isStable } from '../lib/semver.mjs';
import { onlyVersionChanged } from '../lib/version-files.mjs';

const outsideWindows =
  /^(?:docs\/|site\/|tests\/|\.changes\/|apps\/mobile\/|(?:README|CHANGELOG|CONTRIBUTING)\.md$)/;
const ui =
  /^apps\/web\/src\/(?:components\/ui|styles|features\/(?:reader|library|help|appearance))\/.+\.(?:css|tsx?|json)$/;

/** @param {string} previous @param {typeof fileAt} read */
function hasRecentFullTrial(previous, read) {
  let version = previous;
  for (let i = 0; i < 2; i++) {
    const report = JSON.parse(
      read('refs/tags/v' + version, 'docs/readiness/' + version + '/data-preservation.json') ??
        'null',
    );
    if (report?.format !== 3 || !report.runs?.nsis) return false;
    if (report.trialScope === undefined || report.trialScope === 'full') {
      return Boolean(report.runs['nsis-2.1.0'] && report.runs['nsis-2.2.0']);
    }
    version = report.channelBaselines?.nsis?.sourceVersion;
    if (report.trialScope !== 'focused' || typeof version !== 'string' || !isStable(version))
      return false;
  }
  return false;
}

/** @param {string} diff @param {(file:string)=>boolean} versionOnly */
function changedRuntime(diff, versionOnly) {
  let files = 0;
  let lines = 0;
  for (const row of diff.split('\0').filter(Boolean)) {
    const [added, removed, file, ...extra] = row.split('\t');
    if (!file || extra.length) return 'Unreadable change list.';
    if (outsideWindows.test(file) || (/\.test\.tsx?$/.test(file) && ui.test(file))) continue;
    if (!ui.test(file)) {
      if (versionOnly(file)) continue;
      return 'Changes outside the eligible UI paths in ' + file + '.';
    }
    files++;
    lines += Number(added) + Number(removed);
    if (!Number.isSafeInteger(lines) || lines > 500 || files > 12)
      return 'The Windows UI change exceeds 12 files or 500 added and removed lines, or includes binary content.';
  }
  return null;
}

/**
 * Return a reason to require full trials. Only compare immutable Git objects.
 * @param {string} previous @param {string} version @param {string} candidate
 * @param {{run?: typeof git, read?: typeof fileAt}} [sources]
 */
export function fullTrialReason(previous, version, candidate, { run = git, read = fileAt } = {}) {
  const baseline = 'refs/tags/v' + previous;
  if (previous.split('.')[0] !== version.split('.')[0]) return 'Major release.';
  try {
    if (run(['merge-base', '--is-ancestor', baseline, candidate]) === null)
      return 'Published tag missing or outside candidate history.';
    if (!hasRecentFullTrial(previous, read))
      return 'No full trial in the last two published releases.';
    const diff = run(['diff', '--numstat', '-z', '--no-renames', baseline, candidate, '--']);
    if (diff === null) return 'Cannot compare the published tag and candidate.';
    return changedRuntime(diff, (file) =>
      onlyVersionChanged(file, read(baseline, file), read(candidate, file), version),
    );
  } catch {
    return 'Incomplete prior release evidence.';
  }
}
