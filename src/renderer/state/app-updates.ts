import { atom, getDefaultStore, useAtomValue } from 'jotai';

import * as api from '@renderer/api';
import type { AppUpdateStatus } from '@shared/api';

const store = getDefaultStore();
const statusAtom = atom<AppUpdateStatus>({ state: 'idle' });

/** Subscribe before hydration so the startup check cannot race the snapshot. */
export async function loadAppUpdates(): Promise<void> {
  let receivedUpdate = false;
  api.onApiEvent('updates.changed', (status) => {
    receivedUpdate = true;
    store.set(statusAtom, status);
  });
  const status = await api.getAppUpdateStatus();
  if (!receivedUpdate) store.set(statusAtom, status);
}

export function useAppUpdateStatus(): AppUpdateStatus {
  return useAtomValue(statusAtom);
}

export const downloadAppUpdate = api.downloadAppUpdate;
export const checkForAppUpdates = api.checkForAppUpdates;
export const restartForAppUpdate = api.restartForAppUpdate;
