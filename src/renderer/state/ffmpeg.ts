import { atom, getDefaultStore, useAtomValue } from 'jotai';

import * as api from '@renderer/api';
import { isFfmpegReady } from '@shared/api';
import type { FfmpegResolution, FfmpegStatus } from '@shared/api';

import { openFfmpegInstaller } from './ffmpeg-install';

const store = getDefaultStore();
const resolutionAtom = atom<FfmpegResolution | undefined>(undefined);
const statusAtom = atom((get) => get(resolutionAtom)?.active);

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
  const resolution = await api.getFfmpegResolution();
  store.set(resolutionAtom, resolution);
  if (!isFfmpegReady(resolution.active)) openFfmpegInstaller();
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
