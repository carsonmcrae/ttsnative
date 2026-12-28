// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Produce one self-contained reader for both mobile targets.
 * Scope: Vite bundles local React and the shared formatting functions with no remote scripts.
 * Does NOT belong: Store signing or purchase configuration.
 */

import { build } from 'vite';
import { copyFileSync } from 'node:fs';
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
