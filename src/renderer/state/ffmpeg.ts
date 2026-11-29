import { atom, getDefaultStore, useAtomValue } from 'jotai';

import * as api from '@renderer/api';
import { isFfmpegReady } from '@shared/api';
import type {
  FfmpegResolution,
  FfmpegStatus,
  FfmpegUpdateCheck,
} from '@shared/api';
import { compareFfmpegReleaseVersions } from '@shared/utils/ffmpeg-version';

import { openFfmpegInstaller } from './ffmpeg-install';

const store = getDefaultStore();
const resolutionAtom = atom<FfmpegResolution | undefined>(undefined);
const statusAtom = atom((get) => get(resolutionAtom)?.active);

const updateCheckAtom = atom<FfmpegUpdateCheck | null>(null);
const availableUpdateAtom = atom((get) => {
  const managed = get(resolutionAtom)?.managed;
  const latest = get(updateCheckAtom)?.latestVersion;
  if (!managed || !latest || !isFfmpegReady(managed)) return undefined;
  const installed = managed.ffmpeg.version;
  return installed && (compareFfmpegReleaseVersions(latest, installed) ?? 0) > 0
    ? latest
    : undefined;
});
const activeUpdateAtom = atom((get) =>
  get(resolutionAtom)?.source === 'managed'
    ? get(availableUpdateAtom)
    : undefined
);

export type FfmpegAvailability = 'unknown' | 'ready' | 'missing';

const availabilityAtom = atom<FfmpegAvailability>((get) => {
  const status = get(statusAtom);
  if (!status) return 'unknown';
  return isFfmpegReady(status) ? 'ready' : 'missing';
});

/** Subscribe before reading the first snapshot so updates reach every screen. */
export async function loadFfmpegStatus(): Promise<void> {
  api.onApiEvent('ffmpeg.statusChanged', (resolution) => {
    store.set(resolutionAtom, resolution);
  });
  let receivedUpdate = false;
  api.onApiEvent('ffmpeg.updateCheckChanged', (check) => {
    receivedUpdate = true;
    store.set(updateCheckAtom, check);
  });
  await Promise.all([
    api.getFfmpegResolution().then((resolution) => {
      store.set(resolutionAtom, resolution);
      if (!isFfmpegReady(resolution.active)) openFfmpegInstaller();
    }),
    api.getFfmpegUpdateCheck().then((check) => {
      if (!receivedUpdate) store.set(updateCheckAtom, check);
    }),
  ]);
}

export const detectSystemBinaries = api.detectSystemBinaries;
export const selectFfmpegSource = api.selectFfmpegSource;

export const selectDetectedSystem = (): Promise<boolean> =>
  api.selectFfmpegSource('system', true);

export function useFfmpegResolution(): FfmpegResolution | undefined {
  return useAtomValue(resolutionAtom);
}

export function useFfmpegStatus(): FfmpegStatus | undefined {
  return useAtomValue(statusAtom);
}

export function useFfmpegAvailability(): FfmpegAvailability {
  return useAtomValue(availabilityAtom);
}

export function useFfmpegUpdate(): string | undefined {
  return useAtomValue(availableUpdateAtom);
}

export function useActiveFfmpegUpdate(): string | undefined {
  return useAtomValue(activeUpdateAtom);
}
