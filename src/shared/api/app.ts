/**
 * Contract of the `app` API namespace: method signatures, payload types, and
 * the namespace's slice of the bridged-method allowlist. Implementations live
 * in `src/main/api/app.ts`.
 */

/**
 * Runtime-resolved information about the running application — facts the
 * main process must DO WORK to produce (probe a binary, later check for
 * updates), so they arrive lazily and may change while the app runs.
 * Everything knowable statically at app start (build identity, environment
 * versions, platform) is a preload-baked constant instead — `AppConstants`
 * (`window.appConstants`), see `./app-constants`.
 *
 * `undefined` fields have no resolvable value yet; consumers skip rendering
 * them.
 */
export type AppInfo = {
  /**
   * Version of the RESOLVED ffmpeg binary — probed from the path the
   * three-way source setting points at (system install / app-managed
   * download / user-picked file), never persisted — `undefined` until a
   * binary is configured and its probe succeeds (step 4 in AGENTS.md
   * "Roadmap").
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
  /** Runtime-resolved information about the running application. */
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
