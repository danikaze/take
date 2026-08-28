/**
 * Single source of truth for the renderer-callable application API.
 *
 * Every function the web UI can call lives in the `AppApi` interface, and every
 * method must also appear in the `API_METHOD_NAMES` allowlist (a compile-time
 * guard below enforces this). The preload script only bridges allowlisted
 * methods, so nothing else ever crosses the IPC boundary.
 *
 * To add a new API method, see "Adding a new API method" in AGENTS.md.
 */

export type AppInfo = {
  appVersion: string;
  electronVersion: string;
  chromeVersion: string;
  nodeVersion: string;
  platform: string;
};

export type PingResult = {
  echoed: string;
  receivedAt: string;
};

export type AppApi = {
  /** Echo a message through the main process (hello-world IPC round-trip). */
  ping(message: string): Promise<PingResult>;
  /** Static information about the running application. */
  getAppInfo(): Promise<AppInfo>;
};

export type ApiMethodName = keyof AppApi;

/** Explicit allowlist of bridged methods — the preload exposes these and nothing else. */
export const API_METHOD_NAMES = [
  'ping',
  'getAppInfo',
] as const satisfies readonly ApiMethodName[];

/**
 * Compile-time guard: if a method is added to `AppApi` but not to
 * `API_METHOD_NAMES`, this constant stops typechecking.
 */
type MissingFromAllowlist = Exclude<
  ApiMethodName,
  (typeof API_METHOD_NAMES)[number]
>;
type AssertAllMethodsListed = MissingFromAllowlist extends never
  ? true
  : [
      'These AppApi methods are missing from API_METHOD_NAMES:',
      MissingFromAllowlist,
    ];
export const ALL_API_METHODS_LISTED: AssertAllMethodsListed = true;

export const API_CHANNEL_PREFIX = 'app-api:';

/** IPC channel name for a given API method. */
export function apiChannel(name: ApiMethodName): string {
  return `${API_CHANNEL_PREFIX}${name}`;
}

export type InvokeFn = (
  channel: string,
  ...args: unknown[]
) => Promise<unknown>;

/**
 * Builds the object exposed to the renderer via `contextBridge`.
 *
 * Kept here (rather than inline in the preload) so the mapping from method
 * name to IPC channel is unit-testable without an Electron runtime.
 */
export function createApiBridge(invoke: InvokeFn): AppApi {
  const bridge: Partial<
    Record<ApiMethodName, (...args: unknown[]) => Promise<unknown>>
  > = {};
  for (const name of API_METHOD_NAMES) {
    bridge[name] = (...args: unknown[]) => invoke(apiChannel(name), ...args);
  }
  return bridge as unknown as AppApi;
}
