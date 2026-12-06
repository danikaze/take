/**
 * Single source of truth for the renderer-callable application API.
 *
 * The API is organized in **namespaces** (`app`, `settings`, `jobs`, `media`,
 * `dialogs`, `ffmpeg`, `logs`, …): the renderer calls
 * `window.appApi.<namespace>.<method>(…)`, and main pushes notifications the
 * renderer receives through `window.appApi.events.on('<namespace>.<event>', …)`
 * — one IPC channel per method AND per event, under one naming rule
 * (`take:<namespace>.<name>`). Each namespace's contract (method signatures, payload types,
 * its slices of the method and event allowlists) lives in its own
 * `./<namespace>.ts`, mirroring the implementations in
 * `src/main/api/<namespace>.ts`; this file composes the namespaces and holds
 * the IPC plumbing shared by all of them. The preload script only bridges
 * allowlisted methods and events, so nothing else ever crosses the IPC
 * boundary.
 *
 * To add a new API method or event, see "Adding a new API method" / "Adding
 * an API event" in AGENTS.md.
 */
import { isOneOf } from '@shared/utils/one-of';

import { APP_EVENT_NAMES, APP_METHOD_NAMES } from './app';
import type { AppApiNamespace, AppLifecycleEvents } from './app';
import { DIALOGS_METHOD_NAMES } from './dialogs';
import type { DialogsApiNamespace } from './dialogs';
import { FFMPEG_EVENT_NAMES, FFMPEG_METHOD_NAMES } from './ffmpeg';
import type { FfmpegApiEvents, FfmpegApiNamespace } from './ffmpeg';
import { JOBS_EVENT_NAMES, JOBS_METHOD_NAMES } from './jobs';
import type { JobsApiEvents, JobsApiNamespace } from './jobs';
import { LOGS_EVENT_NAMES, LOGS_METHOD_NAMES } from './logs';
import type { LogsApiEvents, LogsApiNamespace } from './logs';
import { MEDIA_EVENT_NAMES, MEDIA_METHOD_NAMES } from './media';
import type { MediaApiEvents, MediaApiNamespace } from './media';
import { SETTINGS_METHOD_NAMES } from './settings';
import type { SettingsApiNamespace } from './settings';
import {
  SUBTITLE_CONNECTION_EVENTS,
  SUBTITLE_CONNECTION_METHODS,
} from './subtitle-connections';
import type {
  SubtitleConnectionEvents,
  SubtitleConnectionsApi,
} from './subtitle-connections';
import { UPDATES_EVENT_NAMES, UPDATES_METHOD_NAMES } from './updates';
import type { UpdatesApiEvents, UpdatesApiNamespace } from './updates';

export type { DownloadedSubtitle } from './subtitle-connections';

export * from './app';
export * from './app-constants';
export * from './app-files';
export * from './dialogs';
export * from './ffmpeg';
export type * from './ffmpeg-install';
export * from './jobs';
export * from './logs';
export * from './media';
export * from './settings';
export * from './updates';

/**
 * The full application API, one property per namespace. Each namespace's
 * methods are implemented in `src/main/api/<namespace>.ts`.
 */
export type AppApi = {
  /** App-level information and diagnostics. */
  app: AppApiNamespace;
  /** The persisted settings store (`electron-store`, main-owned). */
  settings: SettingsApiNamespace;
  /** The main-owned job list (`src/main/jobs`). */
  jobs: JobsApiNamespace;
  /** The open media file, as main knows and serves it (`take-media://`). */
  media: MediaApiNamespace;
  /** Native OS dialogs, resolving to paths. */
  dialogs: DialogsApiNamespace;
  /** The ffmpeg/ffprobe binary resolution (`src/main/binaries`). */
  ffmpeg: FfmpegApiNamespace;
  /** The application log (`src/main/logs`). */
  logs: LogsApiNamespace;
  updates: UpdatesApiNamespace;
  subtitleConnections: SubtitleConnectionsApi;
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
  jobs: JOBS_METHOD_NAMES,
  media: MEDIA_METHOD_NAMES,
  dialogs: DIALOGS_METHOD_NAMES,
  ffmpeg: FFMPEG_METHOD_NAMES,
  logs: LOGS_METHOD_NAMES,
  updates: UPDATES_METHOD_NAMES,
  subtitleConnections: SUBTITLE_CONNECTION_METHODS,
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

/**
 * Every push event main can send, keyed by its namespaced name — composed
 * from each namespace's `<Namespace>ApiEvents`. Payloads are FULL snapshots,
 * never deltas (see roadmap 5.2 in AGENTS.md).
 */
export type AppApiEvents = AppLifecycleEvents &
  JobsApiEvents &
  MediaApiEvents &
  FfmpegApiEvents &
  LogsApiEvents &
  UpdatesApiEvents &
  SubtitleConnectionEvents;

/** A push event's name (`<namespace>.<event>`). */
export type ApiEventName = keyof AppApiEvents;

/**
 * Explicit allowlist of bridged events — the preload subscribes to these
 * events' channels and nothing else. Each namespace module owns its slice.
 */
export const API_EVENT_NAMES = [
  ...APP_EVENT_NAMES,
  ...JOBS_EVENT_NAMES,
  ...MEDIA_EVENT_NAMES,
  ...FFMPEG_EVENT_NAMES,
  ...LOGS_EVENT_NAMES,
  ...UPDATES_EVENT_NAMES,
  ...SUBTITLE_CONNECTION_EVENTS,
] as const satisfies readonly ApiEventName[];

/** Compile-time guard: every `AppApiEvents` key must be in `API_EVENT_NAMES`. */
type MissingFromEventAllowlist = Exclude<
  ApiEventName,
  (typeof API_EVENT_NAMES)[number]
>;
type AssertAllEventsListed = MissingFromEventAllowlist extends never
  ? true
  : [
      'These AppApiEvents are missing from API_EVENT_NAMES:',
      MissingFromEventAllowlist,
    ];
export const ALL_API_EVENTS_LISTED: AssertAllEventsListed = true;

/**
 * Whether an untrusted value names a bridged event.
 *
 * @param value - The candidate name.
 * @returns `true` when `value` is an allowlisted {@link ApiEventName}.
 */
export const isApiEventName = isOneOf(API_EVENT_NAMES);

/**
 * A listener for one push event.
 *
 * @typeParam K - The event name.
 */
export type ApiEventListener<K extends ApiEventName> = (
  payload: AppApiEvents[K]
) => void;

/** The renderer-facing event surface: `window.appApi.events`. */
export type ApiEvents = {
  /**
   * Listens for one push event on its own channel. Throws on a name outside
   * the allowlist.
   *
   * @typeParam K - The event name.
   * @param name - The event to listen for.
   * @param listener - Called with every payload.
   * @returns A function that stops listening.
   */
  on<K extends ApiEventName>(
    name: K,
    listener: ApiEventListener<K>
  ): () => void;
};

/**
 * The full object the preload exposes as `window.appApi`: the method
 * namespaces of {@link AppApi} plus the `events` surface.
 */
export type AppBridge = AppApi & {
  /** Push events from main (see {@link ApiEvents}). */
  events: ApiEvents;
};

/**
 * Prefix of every IPC channel of the API, in both directions. A fixed
 * protocol token named after the app — deliberately NOT derived from
 * `productName`: channel names are internal wiring that must not change with
 * branding (and `src/shared` can't read electron-builder.yml anyway). It
 * keeps our traffic distinct from Electron's own channels and filterable in
 * Devtron.
 */
export const API_CHANNEL_PREFIX = 'take:';

/**
 * IPC channel of an API method — the renderer's `invoke`, main's `handle`
 * (`getInfo` in `app` → `take:app.getInfo`).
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

/**
 * IPC channel of a push event — main's `webContents.send`, the preload's
 * `ipcRenderer.on` (`jobs.changed` → `take:jobs.changed`). The same rule as
 * {@link apiChannel}, since event names are already namespaced.
 *
 * @param name - The event name.
 * @returns The IPC channel name.
 */
export function apiEventChannel(name: ApiEventName): string {
  return `${API_CHANNEL_PREFIX}${name}`;
}

/** Signature of the raw `ipcRenderer.invoke` the bridge is built over. */
export type InvokeFn = (
  channel: string,
  ...args: unknown[]
) => Promise<unknown>;

/**
 * Signature of the raw channel subscription the bridge's `events` are built
 * over: `ipcRenderer.on(channel, …)` in the preload, wrapped so the listener
 * receives the payload only (the `IpcRendererEvent` carries `sender` and
 * never reaches the page). Returns the matching `removeListener`.
 */
export type ListenFn = (
  channel: string,
  listener: (payload: unknown) => void
) => () => void;

/**
 * Builds the object exposed to the renderer via `contextBridge`: one
 * invoke-backed function per allowlisted method, plus `events.on`, which
 * subscribes to ONE allowlisted event's own channel — the same per-name
 * channel rule as the methods, so Devtron shows `take:jobs.changed` rather
 * than an opaque shared channel.
 *
 * Kept here (rather than inline in the preload) so the channel mapping is
 * unit-testable without an Electron runtime.
 *
 * @param invoke - The raw invoke function (`ipcRenderer.invoke` in preload).
 * @param listen - The raw channel subscription (see {@link ListenFn}).
 * @returns The namespaced API object backed by IPC calls, with `events`.
 */
export function createApiBridge(invoke: InvokeFn, listen: ListenFn): AppBridge {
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

  const events: ApiEvents = {
    on(name, listener) {
      if (!isApiEventName(name)) {
        throw new Error(`Unknown API event: ${String(name)}`);
      }
      return listen(
        apiEventChannel(name),
        listener as (payload: unknown) => void
      );
    },
  };

  return { ...bridge, events } as unknown as AppBridge;
}
