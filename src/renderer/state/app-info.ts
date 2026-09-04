import { atom, getDefaultStore, useAtomValue } from 'jotai';
import { unwrap } from 'jotai/utils';

import { getAppInfo } from '@renderer/api';
import type { AppInfo } from '@shared/api';

const store = getDefaultStore();

/**
 * The app's runtime-resolved information (`AppInfo` — today just the ffmpeg
 * version, unresolved until step 4), fetched from the main process on the
 * first read and cached (jotai never re-runs an async read atom). Static
 * build/environment facts are NOT here — they are preload-baked constants
 * (`useAppConstants()` in `renderer/shared/app-constants`). When step 4
 * makes the ffmpeg binary re-resolvable (custom path setting), this becomes
 * a re-fetched/pushed atom per the shapes in AGENTS.md "State management".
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
 *   simply skip the unresolved rows — the About screen's ffmpeg line).
 */
export function useAppInfo(): AppInfo | undefined {
  return useAtomValue(unwrappedAppInfoAtom);
}

/**
 * {@link AppInfo}, for state-layer code that isn't a component and so can't
 * call {@link useAppInfo} — `loadDemoMedia` in `state/workspace.ts` awaits
 * this to gate on `isPackaged` before ever touching its mock/debug fixture.
 * Shares the SAME cached fetch every consumer (including `useAppInfo()`)
 * does — reading `appInfoAtom` here doesn't trigger a second IPC round trip.
 *
 * @returns A promise for the current {@link AppInfo}.
 */
export function readAppInfo(): Promise<AppInfo> {
  return store.get(appInfoAtom);
}
