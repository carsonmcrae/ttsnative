// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the bundled phone UI at small viewports.
 * Scope: Local deterministic native bridge simulations in Chromium and WebKit.
 * Does NOT belong: Production billing or connecting to a desktop library.
 */

import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests',
  outputDir: '../../.tools/mobile-tests',
  use: { viewport: { width: 375, height: 740 }, isMobile: true, hasTouch: true },
  projects: [
    { name: 'Android bridge', use: { browserName: 'chromium' } },
    { name: 'iPhone bridge', use: { browserName: 'webkit' } },
  ],
});
