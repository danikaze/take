import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests drive the BUILT app (out/) with Playwright's Electron
 * support. Run `npm run build` (or at least `electron-vite build`) first.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  // Empties the previous run's temp folder (`<temp>/take-media-tool/e2e/`).
  globalSetup: './tests/e2e/global-setup.ts',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    trace: 'retain-on-failure',
  },
});
