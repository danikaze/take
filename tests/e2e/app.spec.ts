import { _electron as electron, expect, test } from '@playwright/test';

/**
 * Launches the built app (run `npm run build` first) and verifies:
 * - the window boots and renders the React UI
 * - the typed IPC bridge works end to end (getAppInfo + ping round-trip)
 */
test('boots, renders the UI and completes an IPC round-trip', async () => {
  // Launch with the package root so Electron reads package.json (main entry + app version).
  const app = await electron.launch({ args: ['.'] });
  const window = await app.firstWindow();

  await expect(
    window.getByRole('heading', { name: 'Electron Sub App' })
  ).toBeVisible();

  // getAppInfo(): version info fetched from the main process on mount.
  await expect(window.getByTestId('app-info')).toContainText('Electron');
  await expect(window.getByTestId('app-info')).toContainText('0.1.0');

  // ping(): interactive round-trip through ipcMain.handle.
  await window.getByTestId('ping-input').fill('e2e says hi');
  await window.getByTestId('ping-button').click();
  await expect(window.getByTestId('ping-result')).toContainText('e2e says hi');

  await app.close();
});
