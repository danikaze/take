import { _electron as electron, expect, test } from '@playwright/test';

import type { AppApi } from '@shared/api';

/**
 * Launches the built app (run `npm run build` first) and verifies:
 * - the window boots and renders the app shell (top bar, nav rail, screen)
 * - the nav rail switches screens (navigation atom round-trip)
 * - the typed IPC bridge works end to end (ping through window.appApi)
 */
test('boots, renders the shell, navigates and completes an IPC round-trip', async () => {
  // Launch with the package root so Electron reads package.json (main entry + app version).
  const app = await electron.launch({ args: ['.'] });
  const window = await app.firstWindow();

  // Shell boots with the Workspace screen active.
  await expect(window.getByText('Media Tools App')).toBeVisible();
  await expect(
    window.getByRole('heading', { name: 'Workspace' })
  ).toBeVisible();

  // Nav rail: switch to Jobs, then Settings. Scoped to the rail — other
  // shell buttons may mention the screen names too (e.g. the status bar's
  // "no background jobs").
  const navRail = window.getByRole('navigation');
  await navRail.getByRole('button', { name: 'Jobs' }).click();
  await expect(window.getByRole('heading', { name: 'Jobs' })).toBeVisible();
  await navRail.getByRole('button', { name: 'Settings' }).click();
  await expect(window.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await navRail.getByRole('button', { name: 'About' }).click();
  await expect(window.getByRole('heading', { name: 'About' })).toBeVisible();

  // ping(): round-trip through ipcMain.handle. No UI exercises the API while
  // the screens run on mock state (real calls arrive with the jobs API,
  // step 5), so drive the preload bridge directly.
  const pong = await window.evaluate(() => {
    const { appApi } = globalThis as unknown as { appApi: AppApi };
    return appApi.ping('e2e says hi');
  });
  expect(pong.echoed).toBe('e2e says hi');

  await app.close();
});
