/**
 * Contract of the `app` API namespace: method signatures, payload types, and
 * the namespace's slice of the bridged-method allowlist. Implementations live
 * in `src/main/api/app.ts`.
 */
import type { LayoutPreset } from './settings';

/**
 * Runtime information about the running application that only the main
 * process knows or must DO WORK to produce (`app.isPackaged`; later an
 * update check), fetched lazily and cached once. Everything knowable
 * statically at app start (build identity, environment versions, platform)
 * is a preload-baked constant instead — `AppConstants`
 * (`window.appConstants`), see `./app-constants` — and anything that CHANGES
 * while the app runs gets its own pushed namespace, never a field here: the
 * resolved ffmpeg/ffprobe binaries are `ffmpeg.getStatus()` +
 * `ffmpeg.statusChanged` (`./ffmpeg`).
 */
export type AppInfo = {
  /**
   * Whether this is a packaged (electron-builder/asar) install —
   * `app.isPackaged`, main-process-only, hence here rather than
   * `AppConstants` (whose whole contract is ZERO IPC — see its doc). `false`
   * for `npm run dev` AND for an unpacked `npm run build` run (`electron .`
   * against `out/`, including the e2e suite) — `true` only for a real,
   * installed distribution. Gates mock/debug entry points (`loadDemoMedia`
   * in `state/workspace.ts` and the empty state's "Load demo file" entry
   * that reaches it) so they run in every dev/test context but never
   * for a real user, without breaking e2e coverage of the built app (see
   * AGENTS.md roadmap 3.13 for why a build-time-only check couldn't do
   * this).
   */
  isPackaged: boolean;
  /** Whether startup redirected storage to the portable data directory. */
  isPortable: boolean;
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
  /** Opens the requested license document in the system viewer. */
  openLicense(document: 'app' | 'third-party'): Promise<void>;
  /** Opens a local directory or the containing directory of a local file. */
  showPathFolder(path: string): Promise<void>;
  /** Updates the native window minimum for the visible Workspace panels. */
  setWorkspacePanels(panels: LayoutPreset[]): Promise<void>;
  /** Whether a quit request is waiting for the user's decision. */
  isQuitRequested(): Promise<boolean>;
  /** Cancels or accepts the pending quit request. */
  resolveQuitRequest(discard: boolean): Promise<void>;
};

/**
 * The `app` slice of the bridged-method allowlist, aggregated into
 * `API_METHOD_NAMES` in `./index`. The `satisfies` clause catches a
 * misspelled or non-existent method name.
 */
export const APP_METHOD_NAMES = [
  'ping',
  'getInfo',
  'openLicense',
  'showPathFolder',
  'setWorkspacePanels',
  'isQuitRequested',
  'resolveQuitRequest',
] as const satisfies readonly (keyof AppApiNamespace & string)[];

/** App lifecycle notifications sent to the renderer. */
export type AppLifecycleEvents = { 'app.quitRequested': boolean };

/** The app namespace's bridged lifecycle events. */
export const APP_EVENT_NAMES = [
  'app.quitRequested',
] as const satisfies readonly (keyof AppLifecycleEvents)[];
