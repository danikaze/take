import { mkdir } from 'node:fs/promises';

import { BrowserWindow, dialog } from 'electron';
import type { OpenDialogOptions } from 'electron';

import { log } from '@main/logs';
import { formatCacheFolder, resolveCacheFolder } from '@main/settings';
import type { AppApi } from '@shared/api';
import {
  AUDIO_FILE_EXTENSIONS,
  SUBTITLE_FILE_EXTENSIONS,
} from '@shared/utils/stream-file';
import { VIDEO_FILE_EXTENSIONS } from '@shared/utils/video-file';

/**
 * The window a dialog attaches to as a modal sheet: the focused one, else
 * the first — `undefined` only with no window at all, when the dialog shows
 * unparented rather than not at all.
 */
function parentWindow(): BrowserWindow | undefined {
  return BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
}

/** Shows a single-file picker and returns the selected path, if any. */
export async function pickFile(
  options: OpenDialogOptions
): Promise<string | undefined> {
  const parent = parentWindow();
  const result = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options);
  const [picked] = result.canceled ? [] : result.filePaths;
  log.debug(
    picked === undefined
      ? `${options.title} dialog cancelled`
      : `${options.title} dialog picked ${picked}`
  );
  return picked;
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
  async chooseCacheFolder() {
    const defaultPath = resolveCacheFolder();
    await mkdir(defaultPath, { recursive: true }).catch((error: unknown) => {
      log.warn('Could not prepare the cache folder for the picker:', error);
    });
    const picked = await pickFile({
      title: 'Choose cache folder',
      defaultPath,
      properties: ['openDirectory'],
    });
    return picked === undefined ? undefined : formatCacheFolder(picked);
  },
  openMedia() {
    return pickFile({
      title: 'Open media',
      properties: ['openFile'],
      filters: [
        { name: 'Video files', extensions: [...VIDEO_FILE_EXTENSIONS] },
      ],
    });
  },
  chooseInputFile() {
    return pickFile({
      title: 'Add a subtitle or audio stream',
      properties: ['openFile'],
      filters: [
        {
          name: 'Subtitle and audio files',
          extensions: [...SUBTITLE_FILE_EXTENSIONS, ...AUDIO_FILE_EXTENSIONS],
        },
      ],
    });
  },
};
