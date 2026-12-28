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
