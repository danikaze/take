import { atom, useAtomValue } from 'jotai';
import { unwrap } from 'jotai/utils';

import { getAppInfo } from '@renderer/api';
import type { AppInfo } from '@shared/api';

/**
 * The static app/build information, fetched from the main process on the
 * first read and cached for the app's lifetime (jotai never re-runs an async
 * read atom, and the data cannot change while the app runs).
 *
 * The first API-backed state domain: components go through {@link useAppInfo}
 * and never call the API wrappers themselves (see AGENTS.md "State
 * management").
 */
const appInfoAtom = atom(() => getAppInfo());

/** Sync view of {@link appInfoAtom}: `undefined` until the fetch resolves. */
const unwrappedAppInfoAtom = unwrap(appInfoAtom);

/**
 * The app/build information, shared app-wide: the main process is asked once,
 * when the first consumer mounts; every consumer gets the same cached object.
 * A failed fetch throws on read — fail loudly, like the bridge's own guard.
 *
 * @returns The {@link AppInfo}, or `undefined` while it loads (consumers
 *   render their loading state — the About screen's spinner, the top bar's
 *   empty title slot).
 */
export function useAppInfo(): AppInfo | undefined {
  return useAtomValue(unwrappedAppInfoAtom);
}
