import { atom, getDefaultStore, useAtomValue } from 'jotai';
import { unwrap } from 'jotai/utils';

import { getAppInfo, openLicense as openLicenseFile } from '@renderer/api';
import type { AppInfo } from '@shared/api';

const store = getDefaultStore();

/**
 * The app's runtime information (`AppInfo` — today just `isPackaged`),
 * fetched from the main process on the first read and cached (jotai never
 * re-runs an async read atom — fine for facts fixed for the app's lifetime;
 * anything that changes while the app runs lives in a pushed domain like
 * `state/ffmpeg.ts` instead). Static build/environment facts are NOT here
 * either — they are preload-baked constants (`useAppConstants()` in
 * `renderer/shared/app-constants`).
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
 *   treat that as "not yet known" — the dev-only entries stay hidden).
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

export function openLicense(
  document: Parameters<typeof openLicenseFile>[0]
): Promise<void> {
  return openLicenseFile(document);
}
