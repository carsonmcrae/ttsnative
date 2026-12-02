// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Resolve the published source bytes for each installed Windows upgrade independently.
 * Scope: The official US x64 Microsoft Store catalog and TTSNative's GitHub release EXE digests.
 * Does NOT belong: Executing, signing or publishing packages.
 */
import { compareVersions } from '../lib/semver.mjs';

export const storeCatalogUrl =
  'https://displaycatalog.mp.microsoft.com/v7.0/products/9PP3BKBDJP9R?market=US&languages=en-us';
const STORE_FAMILY = 'CarsonMcRae.TTSNative_ecs8pz4eqe1py';
const packageName = /^CarsonMcRae\.TTSNative_(\d+\.\d+\.\d+)\.(\d+)_x64__ecs8pz4eqe1py$/;

/** @typedef {{version:string, fullName:string, sha256:string}} StoreBaseline */
/** @typedef {{latestDirect:string, installers:Record<string,string>, store:StoreBaseline}} PublishedPackages */

/** @param {any} pkg @param {RegExpExecArray} match @returns {StoreBaseline|null} */
function catalogEntry(pkg, match) {
  const [, version, revision] = match;
  if (
    !version ||
    revision !== '0' ||
    pkg.HashAlgorithm !== 'SHA256' ||
    typeof pkg.Hash !== 'string' ||
    !/^[A-Za-z0-9+/]{43}=$/.test(pkg.Hash)
  )
    return null;
  const sha256 = Buffer.from(pkg.Hash, 'base64').toString('hex');

  return { version, fullName: pkg.PackageFullName, sha256 };
}

/** @param {Map<string,StoreBaseline>} found @param {any} pkg */
function collectStorePackage(found, pkg) {
  if (pkg.PackageFamilyName !== STORE_FAMILY || pkg.PackageFormat !== 'Msix') return true;
  const match = packageName.exec(pkg.PackageFullName);
  if (!match) return true;
  const item = catalogEntry(pkg, match);
  if (!item) return false;
  const { version, sha256 } = item;
  const existing = found.get(version);
  if (existing && existing.sha256 !== sha256) return false;
  found.set(version, item);
  return true;
}

/** @param {any} catalog @returns {StoreBaseline|null} */
export function latestStorePackage(catalog) {
  if (catalog?.Product?.ProductId !== '9PP3BKBDJP9R') return null;
  /** @type {Map<string, StoreBaseline>} */
  const found = new Map();
  const packages = (catalog.Product.DisplaySkuAvailabilities ?? []).flatMap(
    (/** @type {any} */ sku) => sku.Sku?.Properties?.Packages ?? [],
  );
  if (!packages.every((/** @type {any} */ pkg) => collectStorePackage(found, pkg))) return null;
  return [...found.values()].sort((a, b) => compareVersions(b.version, a.version))[0] ?? null;
}

/** @param {any} release @param {string} version */
export function directSourceDigest(release, version) {
  if (
    release?.draft !== false ||
    release.prerelease !== false ||
    release.tag_name !== `v${version}`
  )
    return null;
  const name = `TTSNative-Setup-${version}.exe`;
  const matches = release.assets?.filter(
    (/** @type {any} */ asset) =>
      asset.name === name &&
      asset.browser_download_url ===
        `https://github.com/carsonmcrae/ttsnative/releases/download/v${version}/${name}`,
  );
  return matches?.length === 1
    ? (/^sha256:([a-f0-9]{64})$/.exec(matches[0].digest)?.[1] ?? null)
    : null;
}
