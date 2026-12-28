// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Produce one self-contained reader for both mobile targets.
 * Scope: Vite bundles local React and the shared formatting functions with no remote scripts.
 * Does NOT belong: Store signing or purchase configuration.
 */

import { build } from 'vite';
import { format, resolveConfig } from 'prettier';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../lib/paths.mjs';
const root = path.join(repoRoot, 'apps/mobile');
await build({
  root,
  configFile: false,
  publicDir: false,
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    target: 'es2022',
    license: true,
    lib: {
      entry: path.join(root, 'src/main.tsx'),
      formats: ['iife'],
      name: 'Reader',
      fileName: () => 'reader.js',
      cssFileName: 'reader',
    },
  },
});
copyFileSync(path.join(root, 'index.html'), path.join(root, 'dist/index.html'));

// The offline APKs and Play bundle must exclude the same data from automatic
// transfers. Android 11 and 12+ read different XML formats for this policy.
const policy = path.join(repoRoot, '.tools/android-policy/xml');
mkdirSync(policy, { recursive: true });
const privateDomains = ['root', 'file', 'database', 'sharedpref'];
const excludes = [...privateDomains, ...privateDomains.map((name) => 'device_' + name), 'external']
  .map((name) => '<exclude domain="' + name + '" path="." />')
  .join('\n');
writeFileSync(
  path.join(policy, 'full_backup_content.xml'),
  '<full-backup-content>' + excludes + '</full-backup-content>\n',
);
writeFileSync(
  path.join(policy, 'data_extraction_rules.xml'),
  '<data-extraction-rules><cloud-backup>' +
    excludes +
    '</cloud-backup><device-transfer>' +
    excludes +
    '</device-transfer></data-extraction-rules>\n',
);

const generated = path.join(root, 'ios/Generated');
const catalog = path.join(generated, 'Assets.xcassets');
const icon = path.join(catalog, 'AppIcon.appiconset');
mkdirSync(icon, { recursive: true });
const info = { author: 'xcode', version: 1 };
const style = await resolveConfig(path.join(repoRoot, 'package.json'));
/** @param {string} folder @param {object} asset */
async function writeCatalog(folder, asset) {
  const filename = path.join(folder, 'Contents.json');
  writeFileSync(filename, await format(JSON.stringify(asset), { ...style, filepath: filename }));
}
await writeCatalog(catalog, { info });
await writeCatalog(icon, {
  info,
  images: [{ filename: 'icon.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }],
});
copyFileSync(
  path.join(repoRoot, 'brand/png/ttsnative-app-icon-1024.png'),
  path.join(icon, 'icon.png'),
);
const version = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8')).version;
writeFileSync(path.join(generated, 'Build.xcconfig'), 'MARKETING_VERSION = ' + version + '\n');
