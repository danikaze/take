import type { ElectronApplication } from '@playwright/test';

/**
 * Replaces main's `dialog.showOpenDialog` with a stub resolving to `picked`
 * — or to a cancel, for `undefined`. Playwright can't drive a native OS
 * dialog; the app's `dialogs.openMedia` handler (`src/main/api/dialogs.ts`)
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
