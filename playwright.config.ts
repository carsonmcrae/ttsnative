/**
 * Purpose: Playwright configuration for end-to-end tests against the real app and real models.
 * Scope: Two isolated production-style servers (default :8799 with models, :8798 without), desktop
 *   Chromium for the full suite, Firefox/WebKit for @cross-browser specs, Pixel 7 and iPhone 13
 *   emulation for @mobile specs, fake microphone flags for recording tests.
 * Does NOT belong: Unit tests (Vitest/pytest) or building the UI (`npm run test:e2e` builds first).
 */
import { defineConfig, devices } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const CI = Boolean(process.env.CI);
const port = Number(process.env.LTTS_E2E_PORT ?? 8799);
if (!Number.isInteger(port) || port < 1025 || port > 65535) {
  throw new Error('LTTS_E2E_PORT must be a port from 1025 to 65535.');
}
const baseURL = `http://127.0.0.1:${port}`;
process.env.LTTS_E2E_RUN_ID ??= randomUUID().replaceAll('-', '');

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 180_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      grepInvert: /@mobile/,
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          args: [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
            '--autoplay-policy=no-user-gesture-required',
          ],
        },
      },
    },
    { name: 'firefox', grep: /@cross-browser/, use: devices['Desktop Firefox'] },
    { name: 'webkit', grep: /@cross-browser/, use: devices['Desktop Safari'] },
    { name: 'mobile-chrome', grep: /@mobile/, use: devices['Pixel 7'] },
    { name: 'mobile-safari', grep: /@mobile/, use: devices['iPhone 13'] },
  ],
  webServer: [
    {
      command: `node scripts/e2e-server.mjs --port ${port}`,
      url: `${baseURL}/api/health`,
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      command: `node scripts/e2e-server.mjs --port ${port - 1} --no-models`,
      url: `http://127.0.0.1:${port - 1}/api/health`,
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
