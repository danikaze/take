/**
 * Contract of the `dialogs` API namespace: the native OS dialogs main shows
 * on the renderer's behalf (roadmap 5.9). Each resolves to what the user
 * picked as a PATH — main needs a path for everything — or `undefined` when
 * the dialog was cancelled, never a rejection. Implementations live in
 * `src/main/api/dialogs.ts`.
 */

/** Methods of the `dialogs` namespace: native OS dialogs, resolving to paths. */
export type DialogsApiNamespace = {
  /**
   * Shows the OS open-file dialog for ONE media file, filtered to the video
   * extensions the app accepts (`VIDEO_FILE_EXTENSIONS`) and parented to the
   * app window (a modal sheet). Resolves to the picked absolute path, or
   * `undefined` on cancel.
   */
  openMedia(): Promise<string | undefined>;
  /** Picks one supported subtitle or audio file to add to the loaded video. */
  chooseInputFile(): Promise<string | undefined>;
  /** Picks a cache directory. Electron's user-data directory uses its display label. */
  chooseCacheFolder(): Promise<string | undefined>;
};

/**
 * The `dialogs` slice of the bridged-method allowlist, aggregated into
 * `API_METHOD_NAMES` in `./index`. The `satisfies` clause catches a
 * misspelled or non-existent method name.
 */
export const DIALOGS_METHOD_NAMES = [
  'openMedia',
  'chooseInputFile',
  'chooseCacheFolder',
] as const satisfies readonly (keyof DialogsApiNamespace & string)[];
