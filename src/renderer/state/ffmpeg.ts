import { atom, getDefaultStore, useAtomValue } from 'jotai';

import * as api from '@renderer/api';
import { isFfmpegReady } from '@shared/api';
import type {
  BinaryPaths,
  FfmpegStatus,
  SetPathsResult,
  SystemDetection,
} from '@shared/api';

/**
 * ffmpeg state: the renderer's MIRROR of main's binary resolution (roadmap
 * step 4 — `src/main/binaries`, pushed as `ffmpeg.statusChanged`). Main
 * OWNS it; {@link ffmpegStatusAtom} is written only by the mirror — the
 * push event and the one-time hydration in {@link loadFfmpegStatus} — and
 * every action below is a request to main whose outcome comes back as an
 * event (and, for `setPaths`, as its result). `undefined` until the first
 * snapshot lands, so the shell shows no false warning while the launch
 * resolution (probes, maybe a login-shell lookup) is still running.
 */

import { openFfmpegInstaller } from './ffmpeg-install';

const store = getDefaultStore();

/** The last snapshot main pushed, `undefined` until hydrated. */
const ffmpegStatusAtom = atom<FfmpegStatus | undefined>(undefined);

/**
 * The three states the shell cares about (see {@link useFfmpegAvailability}):
 * not known yet, every binary usable, or something missing — the degraded
 * flow of roadmap 4.6.
 */
export type FfmpegAvailability = 'unknown' | 'ready' | 'missing';

/** {@link FfmpegAvailability} derived from the snapshot. */
const ffmpegAvailabilityAtom = atom<FfmpegAvailability>((get) => {
  const status = get(ffmpegStatusAtom);
  if (!status) return 'unknown';
  return isFfmpegReady(status) ? 'ready' : 'missing';
});

/**
 * Starts mirroring main's resolution: subscribes to `ffmpeg.statusChanged`
 * FIRST, then hydrates from `ffmpeg.getStatus()`. Both carry full
 * snapshots and Electron delivers IPC to one renderer in order, so the
 * later message is always the fresher one — each simply replaces the atom.
 * Started from `main.tsx` alongside the jobs mirror, but NOT awaited by the
 * render gate: `getStatus()` waits for the launch resolution, which a slow
 * login shell could stretch, and the first paint must not.
 *
 * @returns Resolves once the first snapshot is in the atom.
 */
export async function loadFfmpegStatus(): Promise<void> {
  api.onApiEvent('ffmpeg.statusChanged', (status) => {
    store.set(ffmpegStatusAtom, status);
  });
  const status = await api.getFfmpegStatus();
  store.set(ffmpegStatusAtom, status);
  if (!isFfmpegReady(status)) {
    openFfmpegInstaller();
  }
}

/**
 * Asks main to look for system installs again and re-resolve — the
 * Settings screen's "Detect again". The new snapshot arrives as an event.
 *
 * @returns The candidates detection found, per binary.
 */
export function detectSystemBinaries(): Promise<SystemDetection> {
  return api.detectSystemBinaries();
}

/**
 * Configures the binary paths (`''` = back to auto-detection): main probes
 * every non-empty path first and stores nothing unless all pass — see
 * `ffmpeg.setPaths` in the contract. The Settings screen's path editing and
 * picker (roadmap 4.1 b/c) call this.
 *
 * @param paths - The new paths.
 * @returns The new snapshot, or the failure of each rejected path.
 */
export function setBinaryPaths(paths: BinaryPaths): Promise<SetPathsResult> {
  return api.setBinaryPaths(paths);
}

/** The ffmpeg actions, as one stable object for {@link useFfmpegActions}. */
const FFMPEG_ACTIONS = { detectSystemBinaries, setBinaryPaths } as const;

/** What {@link useFfmpegActions} returns. */
export type FfmpegActions = typeof FFMPEG_ACTIONS;

/**
 * The current resolution snapshot — path, version, source and probe error
 * per binary — for the Settings screen's Advanced section.
 *
 * @returns The {@link FfmpegStatus}, or `undefined` until the first snapshot lands.
 */
export function useFfmpegStatus(): FfmpegStatus | undefined {
  return useAtomValue(ffmpegStatusAtom);
}

/**
 * Whether the app has usable binaries — what the shell's status bar keys
 * its warning on. Re-renders only when the tri-state flips, not on every
 * snapshot.
 *
 * @returns The {@link FfmpegAvailability}.
 */
export function useFfmpegAvailability(): FfmpegAvailability {
  return useAtomValue(ffmpegAvailabilityAtom);
}

/**
 * The ffmpeg actions for components ("Detect again", path editing). A
 * stable object — safe to destructure in render.
 *
 * @returns The {@link FfmpegActions}.
 */
export function useFfmpegActions(): FfmpegActions {
  return FFMPEG_ACTIONS;
}
