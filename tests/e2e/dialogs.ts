import type { ElectronApplication, Page } from '@playwright/test';

/**
 * Replaces main's `dialog.showOpenDialog` with a stub resolving to `picked`
 * — or to a cancel, for `undefined`. Playwright can't drive a native OS
 * dialog; the app's picker handlers (`src/main/api/dialogs.ts`)
 * looks the function up on the `dialog` module at call time, so patching the
 * module object in the main process is enough. Each call replaces the
 * previous stub.
 *
 * @param app - The launched app.
 * @param picked - The absolute path the "user" picks, or `undefined` to cancel.
 */
export async function stubOpenDialog(
  app: ElectronApplication,
  picked: string | undefined
): Promise<void> {
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () =>
      path === undefined
        ? { canceled: true, filePaths: [] }
        : { canceled: false, filePaths: [path] };
  }, picked);
}

/**
 * Opens a real file through the top bar with the native picker stubbed.
 *
 * @param app - The launched app.
 * @param window - The app window.
 * @param path - The file the picker returns.
 */
export async function openFromPicker(
  app: ElectronApplication,
  window: Page,
  path: string
): Promise<void> {
  await stubOpenDialog(app, path);
  await window.getByRole('button', { name: 'Open media…' }).click();
}
