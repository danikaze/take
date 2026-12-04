import type { UpdatesApiNamespace } from '@shared/api';

import { bridge } from './bridge';

export const getAppUpdateStatus: UpdatesApiNamespace['getStatus'] = () =>
  bridge().updates.getStatus();
export const checkForAppUpdates: UpdatesApiNamespace['check'] = () =>
  bridge().updates.check();
export const downloadAppUpdate: UpdatesApiNamespace['download'] = () =>
  bridge().updates.download();
export const restartForAppUpdate: UpdatesApiNamespace['restart'] = () =>
  bridge().updates.restart();
