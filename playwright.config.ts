import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests drive the BUILT app (out/) with Playwright's Electron
 * support. Run `npm run build` (or at least `electron-vite build`) first.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    trace: 'retain-on-failure',
  },
});
