// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Validate the temporary Chatterbox Pillow backport against uv's SBOM distribution hashes.
 * Scope: One upstream fix on the public 13.0.0 base, with exact, immutable wheel pins.
 * Does NOT belong: Other Pillow advisories or packages from different sources.
 */
import { BootstrapError } from './log.mjs';

export const pillowBackportVersion = '13.0.0+ttsnative.1';
const repairedAdvisory = 'GHSA-rr9w-vmjp-9cg9';
const upstreamSource = '293218ad059d994baf1777d882911bed6a49704a';
const upstreamFix = 'f1d7ae17507a9131ee5f7599dd045a6ef4d40e08';
const sha256 = /^[a-f0-9]{64}$/;
const rawBase = 'https://raw.githubusercontent.com/carsonmcrae/ttsnative/';
const wheelName =
  /^pillow-13\.0\.0\+ttsnative\.1-cp311-cp311-(?:win32|win_(?:amd64|arm64)|macosx_[\d_]+_(?:x86_64|arm64)|(?:manylinux|musllinux)_[\da-z_.]+)\.whl$/;

/** @typedef {{ url?: string, type?: string, hashes?: { alg: string, content: string }[] }} Reference */
/** @typedef {{ distributionCommit?: string, sourceCommit?: string, patchCommit?: string, wheels?: { file: string, sha256: string }[] }} Manifest */

/** @param {Manifest} manifest */
function pinnedWheels(manifest) {
  if (
    !/^[a-f0-9]{40}$/.test(manifest.distributionCommit ?? '') ||
    manifest.sourceCommit !== upstreamSource ||
    manifest.patchCommit !== upstreamFix ||
    !Array.isArray(manifest.wheels) ||
    !manifest.wheels.length
  ) {
    throw new BootstrapError('The Pillow backport lacks its upstream and distribution provenance.');
  }
  const expected = new Map();
  for (const wheel of manifest.wheels) {
    if (!wheelName.test(wheel.file) || !sha256.test(wheel.sha256) || expected.has(wheel.file)) {
      throw new BootstrapError('The Pillow backport manifest has an invalid or duplicate wheel.');
    }
    expected.set(wheel.file, wheel.sha256);
  }
  return expected;
}

/** @param {Reference[]} references @param {Manifest} manifest */
export function verifyPillowBackport(references, manifest) {
  const expected = pinnedWheels(manifest);
  const prefix = `${rawBase}${manifest.distributionCommit}/vendor/pillow/`;
  for (const reference of references.filter(({ type }) => type === 'distribution')) {
    const url = reference.url ?? '';
    const file = decodeURIComponent(url.startsWith(prefix) ? url.slice(prefix.length) : '');
    const hashes = (reference.hashes ?? []).filter(({ alg }) => alg === 'SHA-256');
    if (
      hashes.length !== 1 ||
      hashes[0]?.content !== expected.get(file) ||
      !expected.delete(file)
    ) {
      throw new BootstrapError('A locked Pillow wheel does not match its backport artifact pin.');
    }
  }
  if (expected.size) {
    throw new BootstrapError('The Pillow backport lock does not contain every pinned wheel.');
  }
  return {
    advisory: repairedAdvisory,
    upstreamFix,
    distributionCommit: manifest.distributionCommit,
  };
}

/** @param {{ advisories?: string[] | null, verifiedBackport?: { advisory: string } }} entry */
export function unresolvedPythonAdvisories(entry) {
  return (entry.advisories ?? []).filter((id) => id !== entry.verifiedBackport?.advisory);
}
