/**
 * Contract of the `app` API namespace: method signatures, payload types, and
 * the namespace's slice of the bridged-method allowlist. Implementations live
 * in `src/main/api/app.ts`.
 */

/**
 * Static information about the running application and its build.
 *
 * `undefined` fields have no resolvable value yet (no git checkout at build
 * time, ffmpeg not bundled until step 4); consumers skip rendering them.
 */
export type AppInfo = {
  /**
   * The app title — electron-builder.yml's `productName`, baked in at build
   * time (see AGENTS.md "App identity & build info").
   */
  productName: string;
  /** The product tagline (package.json `description`, baked in at build time). */
  description: string;
  /** The app author (package.json `author`, baked in at build time). */
  author: string;
  /** The app version (package.json `version`, via `app.getVersion()`). */
  appVersion: string;
  /** The Electron runtime version. */
  electronVersion: string;
  /** The bundled Chromium version. */
  chromeVersion: string;
  /** The embedded Node.js version. */
  nodeVersion: string;
  /** The OS platform (`darwin`, `win32`, `linux`, …). */
  platform: string;
  /**
   * Short hash of the last git commit at build time, or `undefined` when git
   * was unavailable (e.g. built from a source tarball).
   */
  commitHash: string | undefined;
  /**
   * ISO 8601 timestamp of the last git commit at build time, or `undefined`
   * when git was unavailable.
   */
  commitDate: string | undefined;
  /**
   * Version of the resolved ffmpeg binary — `undefined` until binaries are
   * bundled (step 4 in AGENTS.md "Roadmap").
   */
  ffmpegVersion: string | undefined;
};

/** Result of `app.ping` (see {@link AppApiNamespace}). */
export type PingResult = {
  /** The message sent, echoed back by the main process. */
  echoed: string;
  /** ISO timestamp of when the main process handled the call. */
  receivedAt: string;
};

/** Methods of the `app` namespace: app-level information and diagnostics. */
export type AppApiNamespace = {
  /** Echo a message through the main process (IPC health check). */
  ping(message: string): Promise<PingResult>;
  /** Static information about the running application and its build. */
  getInfo(): Promise<AppInfo>;
};

/**
 * The `app` slice of the bridged-method allowlist, aggregated into
 * `API_METHOD_NAMES` in `./index`. The `satisfies` clause catches a
 * misspelled or non-existent method name.
 */
export const APP_METHOD_NAMES = [
  'ping',
  'getInfo',
] as const satisfies readonly (keyof AppApiNamespace & string)[];
