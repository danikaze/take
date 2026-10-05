import { BrowserWindow, dialog } from 'electron';
import type { OpenDialogOptions } from 'electron';

import { log } from '@main/logs';
import type { AppApi } from '@shared/api';
import { VIDEO_FILE_EXTENSIONS } from '@shared/utils/video-file';

/**
 * The window a dialog attaches to as a modal sheet: the focused one, else
 * the first — `undefined` only with no window at all, when the dialog shows
 * unparented rather than not at all.
 */
function parentWindow(): BrowserWindow | undefined {
  return BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
}

/**
 * Implementations of the `dialogs` API namespace (contract in
 * `src/shared/api/dialogs.ts`): native OS dialogs, resolving to paths. The
 * `dialog` functions are looked up on the module at call time, which is what
 * lets the e2e suite stub them from the main process (`tests/e2e/dialogs.ts`
 * — Playwright can't drive a native dialog). Typing the object as
 * `AppApi['dialogs']` keeps it in sync with the contract.
 */
export const dialogsHandlers: AppApi['dialogs'] = {
  async openMedia() {
    const options: OpenDialogOptions = {
      title: 'Open media',
      properties: ['openFile'],
      filters: [
        { name: 'Video files', extensions: [...VIDEO_FILE_EXTENSIONS] },
      ],
    };
    const parent = parentWindow();
    const result = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options);
    const [picked] = result.canceled ? [] : result.filePaths;
    log.debug(
      picked === undefined
        ? 'Open media dialog cancelled'
        : `Open media dialog picked ${picked}`
    );
    return picked;
  },
};
