import { app, ipcMain } from 'electron';

import { API_METHOD_NAMES, apiChannel } from '@shared/api';
import type { ApiNamespaceName, AppApi } from '@shared/api';

import { appHandlers, resetQuitApproval, setWorkspacePanels } from './app';
import { dialogsHandlers } from './dialogs';
import { ffmpegHandlers, getBinaryResolver } from './ffmpeg';
import { createJobsQuitDrain, jobsHandlers } from './jobs';
import { logsHandlers } from './logs';
import {
  mediaHandlers,
  registerAudioProxies,
  registerStreamSizes,
  registerMediaProtocol,
} from './media';
import { settingsHandlers } from './settings';
import { subtitleConnectionHandlers } from './subtitle-connections';
import {
  configureAppUpdates,
  installUpdateOnQuit,
  updatesHandlers,
} from './updates';

export { canQuit, growWindowToMinimum } from './app';
export { startFfmpegUpdateChecks } from './ffmpeg';

export { registerLogging } from './logs';
export { registerMediaScheme } from './media';

/**
 * Implementations of every renderer-callable API method, one module per
 * namespace (`./app`, `./settings`, `./jobs`, `./media`, `./dialogs`,
 * `./ffmpeg`, `./logs`, …;
 * `./events` is the outbound side every namespace shares). Typing the object as `AppApi`
 * guarantees the implementations stay in sync with the contract in
 * `src/shared/api` — a missing or mistyped handler is a compile error.
 */
const handlers: Omit<AppApi, 'app'> = {
  settings: settingsHandlers,
  jobs: jobsHandlers,
  media: mediaHandlers,
  dialogs: dialogsHandlers,
  ffmpeg: ffmpegHandlers,
  logs: logsHandlers,
  updates: updatesHandlers,
  subtitleConnections: subtitleConnectionHandlers,
};

/**
 * Registers one `ipcMain.handle` per allowlisted API method, plus the
 * `take-media://` protocol handler — the media namespace's outbound side
 * (its scheme itself is registered earlier, before the app is ready: see
 * `registerMediaScheme`) — and the audio proxies' wiring (the setting
 * they follow, their deletion at quit, the sweep of older launches'
 * leftovers), starts the binary resolution, so the ffmpeg/ffprobe snapshot
 * is on its way before the renderer asks for it, and installs the jobs'
 * quit drain (roadmap 5.8).
 *
 * @param isPortable - Whether startup enabled portable storage.
 * @param confirmQuit - Whether to start shutdown and its cleanup.
 */
export function registerAppApi(
  isPortable: boolean,
  confirmQuit: () => boolean
): void {
  const runtimeHandlers: Omit<AppApi, 'app'> & {
    app: Omit<AppApi['app'], 'setWorkspacePanels'>;
  } = {
    ...handlers,
    app: {
      ...appHandlers,
      async getInfo() {
        return { isPackaged: app.isPackaged, isPortable };
      },
    },
  };
  for (const namespace of Object.keys(API_METHOD_NAMES) as ApiNamespaceName[]) {
    const namespaceHandlers = runtimeHandlers[namespace] as Record<
      string,
      (...args: unknown[]) => Promise<unknown>
    >;
    for (const method of API_METHOD_NAMES[namespace]) {
      if (namespace === 'app' && method === 'setWorkspacePanels') {
        ipcMain.handle(apiChannel(namespace, method), setWorkspacePanels);
        continue;
      }
      const handler = namespaceHandlers[method] as (
        ...args: unknown[]
      ) => Promise<unknown>;
      ipcMain.handle(apiChannel(namespace, method), (_event, ...args) =>
        handler(...args)
      );
    }
  }
  registerMediaProtocol();
  const audioProxies = registerAudioProxies();
  registerStreamSizes();
  getBinaryResolver();
  let drainJobs = createJobsQuitDrain();
  configureAppUpdates(isPortable, () => {
    resetQuitApproval();
    audioProxies.resetQuitCleanup();
    drainJobs = createJobsQuitDrain();
  });
  app.on('before-quit', (event) => {
    if (!confirmQuit()) {
      event.preventDefault();
      return;
    }
    audioProxies.disposeOnQuit(event);
    drainJobs(event);
    installUpdateOnQuit(event);
  });
}
