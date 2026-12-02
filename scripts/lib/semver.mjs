// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Parse, compare and bump semantic versions (https://semver.org) for the release tooling.
 * Scope: MAJOR.MINOR.PATCH with optional pre-release (`-dev.3`) and build metadata (`+branch.sha`),
 *   precedence as the SemVer 2.0.0 specification defines it, and patch/minor/major bumps.
 * Does NOT belong: Where versions are stored (version-files.mjs) or which bump a change needs
 *   (changes.mjs).
 */
import { compareCodeUnits } from './code-unit-order.mjs';

const CORE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const IDENTIFIER = /^[0-9a-zA-Z-]+$/;
const PADDED_NUMBER = /^0\d+$/;

/** @param {string} value @param {string} delimiter @returns {[string, string[]]} */
function splitIdentifiers(value, delimiter) {
  const index = value.indexOf(delimiter);
  if (index === -1) return [value, []];
  return [value.slice(0, index), value.slice(index + 1).split('.')];
}

/**
 * @typedef {{ major: number, minor: number, patch: number, prerelease: string[], build: string[] }} SemVer
 * @typedef {'major' | 'minor' | 'patch' | 'none'} Bump
 */

/** The bump levels from strongest to weakest. */
export const BUMPS = /** @type {const} */ (['major', 'minor', 'patch', 'none']);

/**
 * @param {string} text
 * @returns {SemVer | null}
 */
export function parseVersion(text) {
  const [version, build] = splitIdentifiers(text.trim(), '+');
  const [core, prerelease] = splitIdentifiers(version, '-');
  const match = CORE.exec(core);
  if (!match) return null;
  if (!build.every((id) => IDENTIFIER.test(id))) return null;
  if (!prerelease.every((id) => IDENTIFIER.test(id) && !PADDED_NUMBER.test(id))) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease,
    build,
  };
}

/** @param {string} text */
export function isStable(text) {
  const version = parseVersion(text);
  return version !== null && version.prerelease.length === 0 && version.build.length === 0;
}

/**
 * @param {string} text
 * @returns {SemVer}
 */
function require(text) {
  const version = parseVersion(text);
  if (!version) throw new Error(`"${text}" is not a semantic version (MAJOR.MINOR.PATCH)`);
  return version;
}

/** @param {string} a @param {string} b */
function compareIdentifiers(a, b) {
  const numericA = /^\d+$/.test(a);
  const numericB = /^\d+$/.test(b);
  if (numericA && numericB) return Math.sign(Number(a) - Number(b));
  if (numericA !== numericB) return numericA ? -1 : 1;
  return compareCodeUnits(a, b); // ASCII order, as SemVer asks, for identifiers with letters
}

/**
 * SemVer precedence: negative when `a` is older than `b`, 0 when equal (build metadata is ignored).
 * @param {string} a
 * @param {string} b
 */
export function compareVersions(a, b) {
  const left = require(a);
  const right = require(b);
  for (const key of /** @type {const} */ (['major', 'minor', 'patch'])) {
    if (left[key] !== right[key]) return Math.sign(left[key] - right[key]);
  }
  if (!left.prerelease.length || !right.prerelease.length) {
    return Math.sign(right.prerelease.length - left.prerelease.length);
  }
  const length = Math.max(left.prerelease.length, right.prerelease.length);
  for (let index = 0; index < length; index += 1) {
    const x = left.prerelease[index];
    const y = right.prerelease[index];
    if (x === undefined || y === undefined) return x === undefined ? -1 : 1;
    const order = compareIdentifiers(x, y);
    if (order) return order;
  }
  return 0;
}

/**
 * The next stable version after `version` for a bump (pre-release and build parts are dropped).
 * @param {string} version
 * @param {Bump} bump
 */
export function bumpVersion(version, bump) {
  const { major, minor, patch } = require(version);
  if (bump === 'major') return `${major + 1}.0.0`;
  if (bump === 'minor') return `${major}.${minor + 1}.0`;
  if (bump === 'patch') return `${major}.${minor}.${patch + 1}`;
  return `${major}.${minor}.${patch}`;
}

/**
 * The strongest of several bumps (`none` when there are none; unknown values are ignored).
 * @param {Iterable<Bump>} bumps
 * @returns {Bump}
 */
export function strongestBump(bumps) {
  let best = BUMPS.length - 1;
  for (const bump of bumps) {
    const index = BUMPS.indexOf(bump);
    if (index >= 0) best = Math.min(best, index);
  }
  return /** @type {Bump} */ (BUMPS[best]);
}
