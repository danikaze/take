import type { AppFiles } from '@shared/api';

/**
 * The preload's file helpers (`window.appFiles`), guarded like `bridge()` so
 * a call before the preload ran fails loudly instead of with an opaque
 * `undefined` error.
 */
function files(): AppFiles {
  if (!window.appFiles) {
    throw new Error(
      'window.appFiles is not available — was the preload script loaded?'
    );
  }
  return window.appFiles;
}

/**
 * Resolves the OS path behind a dropped `File` — see `AppFiles.getPathForFile`
 * (`src/shared/api/app-files.ts`). Synchronous: it runs inside the preload,
 * no IPC. Only `state/workspace.ts` calls it (state is the only caller of
 * the API — see AGENTS.md "State management").
 *
 * @param file - The dropped file.
 * @returns Its absolute path, or `''` for a `File` with no file on disk.
 */
export const getPathForFile: AppFiles['getPathForFile'] = (file) =>
  files().getPathForFile(file);
