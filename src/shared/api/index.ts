/**
 * Single source of truth for the renderer-callable application API.
 *
 * The API is organized in **namespaces** (`app`, later `jobs`, `media`, …):
 * the renderer calls `window.appApi.<namespace>.<method>(…)`. Each namespace's
 * contract (method signatures, payload types, and its slice of the method
 * allowlist) lives in its own `./<namespace>.ts`, mirroring the
 * implementations in `src/main/api/<namespace>.ts`; this file composes the
 * namespaces and holds the IPC plumbing shared by all of them. The preload
 * script only bridges allowlisted methods, so nothing else ever crosses the
 * IPC boundary.
 *
 * To add a new API method, see "Adding a new API method" in AGENTS.md.
 */
import { APP_METHOD_NAMES } from './app';
import type { AppApiNamespace } from './app';
import { SETTINGS_METHOD_NAMES } from './settings';
import type { SettingsApiNamespace } from './settings';

export * from './app';
export * from './app-constants';
export * from './settings';

/**
 * The full application API, one property per namespace. Each namespace's
 * methods are implemented in `src/main/api/<namespace>.ts`.
 */
export type AppApi = {
  /** App-level information and diagnostics. */
  app: AppApiNamespace;
  /** The persisted settings store (`electron-store`, main-owned). */
  settings: SettingsApiNamespace;
};

/** A namespace of the application API. */
export type ApiNamespaceName = keyof AppApi;

/**
 * Explicit allowlist of bridged methods, grouped by namespace — the preload
 * exposes these and nothing else. Each namespace module owns its slice.
 */
export const API_METHOD_NAMES = {
  app: APP_METHOD_NAMES,
  settings: SETTINGS_METHOD_NAMES,
} as const satisfies {
  readonly [N in ApiNamespaceName]: readonly (keyof AppApi[N] & string)[];
};

/**
 * Compile-time guard: if a method is added to `AppApi` but not to its
 * namespace in `API_METHOD_NAMES`, this constant stops typechecking. (The
 * `satisfies` clause above already catches a missing/extra NAMESPACE and any
 * misspelled method name.)
 */
type MissingFromAllowlist = {
  [N in ApiNamespaceName]: Exclude<
    keyof AppApi[N] & string,
    (typeof API_METHOD_NAMES)[N][number]
  >;
}[ApiNamespaceName];
type AssertAllMethodsListed = MissingFromAllowlist extends never
  ? true
  : [
      'These AppApi methods are missing from API_METHOD_NAMES:',
      MissingFromAllowlist,
    ];
export const ALL_API_METHODS_LISTED: AssertAllMethodsListed = true;

export const API_CHANNEL_PREFIX = 'app-api:';

/**
 * IPC channel name for a given API method
 * (`getInfo` in `app` → `app-api:app.getInfo`).
 *
 * @param namespace - The method's namespace.
 * @param method - The method name within the namespace.
 * @returns The IPC channel name.
 */
export function apiChannel(
  namespace: ApiNamespaceName,
  method: string
): string {
  return `${API_CHANNEL_PREFIX}${namespace}.${method}`;
}

/** Signature of the raw `ipcRenderer.invoke` the bridge is built over. */
export type InvokeFn = (
  channel: string,
  ...args: unknown[]
) => Promise<unknown>;

/**
 * Builds the object exposed to the renderer via `contextBridge`.
 *
 * Kept here (rather than inline in the preload) so the mapping from
 * namespace + method name to IPC channel is unit-testable without an
 * Electron runtime.
 *
 * @param invoke - The raw invoke function (`ipcRenderer.invoke` in preload).
 * @returns The namespaced API object backed by IPC calls.
 */
export function createApiBridge(invoke: InvokeFn): AppApi {
  const bridge: Record<
    string,
    Record<string, (...args: unknown[]) => Promise<unknown>>
  > = {};
  for (const [namespace, methods] of Object.entries(API_METHOD_NAMES)) {
    const namespaceBridge: Record<
      string,
      (...args: unknown[]) => Promise<unknown>
    > = {};
    for (const method of methods) {
      namespaceBridge[method] = (...args: unknown[]) =>
        invoke(apiChannel(namespace as ApiNamespaceName, method), ...args);
    }
    bridge[namespace] = namespaceBridge;
  }
  return bridge as unknown as AppApi;
}
