/**
 * Purpose: Compare the six appearance snapshots in the pinned Linux Chromium environment.
 * Scope: One browser, an isolated production-style server, and baseline updates by explicit command.
 * Does NOT belong: Cross-browser journeys or real voice-model checks.
 */
import { defineConfig } from '@playwright/test';

const port = 8796;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: 'tests/visual',
  snapshotPathTemplate: '{testDir}/baselines/{arg}{ext}',
  updateSnapshots: 'none',
  outputDir: 'test-results/appearance-visual',
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report/appearance-visual' }],
  ],
  forbidOnly: Boolean(process.env.CI),
  workers: 1,
  expect: {
    toHaveScreenshot: { animations: 'disabled', caret: 'hide', scale: 'css', threshold: 0 },
  },
  use: {
    baseURL,
    browserName: 'chromium',
    headless: true,
    viewport: { width: 1440, height: 960 },
    deviceScaleFactor: 1,
    colorScheme: 'light',
    locale: 'en-US',
    timezoneId: 'UTC',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  },
  webServer: {
    command: `npm run build && node scripts/e2e-server.mjs --port ${port} --no-models`,
    env: { TTSNATIVE_BUILD_VERSION: '2.6.0' },
    url: `${baseURL}/api/health`,
    stdout: 'pipe',
    reuseExistingServer: false,
    timeout: 180_000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
  },
});
