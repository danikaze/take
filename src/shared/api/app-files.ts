/**
 * Contract of `window.appFiles` — the preload-native file helpers the preload
 * exposes next to `window.appConstants` (roadmap 5.9). NOT an IPC namespace:
 * no allowlist entry, no channel. Its one function runs synchronously INSIDE
 * the preload (`webUtils.getPathForFile`, an Electron capability with no
 * main-process counterpart — a `File` can't travel over IPC), so it can't
 * ride the generic invoke bridge.
 *
 * Renderer code never reads the global directly: `renderer/api` wraps it
 * (`getPathForFile`), and the state layer is that wrapper's only caller.
 */
export type AppFiles = {
  /**
   * The OS path behind a `File` the page received from a drag-and-drop (or
   * a file input). Electron 32 removed `File.path`, and main needs a PATH
   * for everything (`media.open`, later the probe). `''` for a `File` with
   * no backing file on disk (one built in memory by script).
   *
   * @param file - The dropped/picked `File`.
   * @returns Its absolute OS path, or `''`.
   */
  getPathForFile(file: File): string;
};
