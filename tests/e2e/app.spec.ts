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

  // Shell boots with the Workspace screen active. The title arrives async
  // from appApi.app.getInfo() — its source of truth is electron-builder.yml's
  // productName (this literal is the one unavoidable duplicate; see AGENTS.md
  // "App identity & build info").
  await expect(window.getByText('Media Tool App')).toBeVisible();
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
  // About renders real data from appApi.app.getInfo(): the product name as
  // the heading and the package.json version.
  await navRail.getByRole('button', { name: 'About' }).click();
  await expect(
    window.getByRole('heading', { name: 'Media Tool App' })
  ).toBeVisible();
  await expect(window.getByText(/^v\d+\.\d+\.\d+/)).toBeVisible();

  // app.ping(): round-trip through ipcMain.handle. The shell/About only call
  // app.getInfo, so drive ping through the preload bridge directly.
  const pong = await window.evaluate(() => {
    const { appApi } = globalThis as unknown as { appApi: AppApi };
    return appApi.app.ping('e2e says hi');
  });
  expect(pong.echoed).toBe('e2e says hi');

  await app.close();
});
