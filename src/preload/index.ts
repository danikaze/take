import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';

import { createApiBridge } from '@shared/api';
import type { AppConstants } from '@shared/api';

import { BUILD_INFO } from './build-info';

/**
 * Exposes the typed application API to the renderer as `window.appApi`
 * (contract: `AppBridge` in src/shared/api).
 *
 * Only methods allowlisted in `API_METHOD_NAMES` are bridged, and `events.on`
 * only subscribes to the channels of events allowlisted in
 * `API_EVENT_NAMES` — one `ipcRenderer.on` per subscription, wrapped so the
 * `IpcRendererEvent` (it carries `sender`) never reaches the page, with the
 * matching `removeListener` as the unsubscribe. `ipcRenderer` itself is never
 * exposed to the page.
 */
contextBridge.exposeInMainWorld(
  'appApi',
  createApiBridge(
    (channel, ...args) => ipcRenderer.invoke(channel, ...args),
    (channel, listener) => {
      const wrapped = (_event: IpcRendererEvent, payload: unknown): void =>
        listener(payload);
      ipcRenderer.on(channel, wrapped);
      return () => {
        ipcRenderer.removeListener(channel, wrapped);
      };
    }
  )
);

/**
 * Exposes the static app constants as `window.appConstants` (contract:
 * `AppConstants` in src/shared/api): the build identity baked into THIS
 * bundle (`./build-info`) plus the environment facts the sandboxed preload
 * knows natively through its polyfilled `process` — composed synchronously,
 * no IPC, immutable for the app's lifetime. Renderer code consumes them only
 * through `useAppConstants()` (src/renderer/shared/app-constants), which
 * also covers the preload-less environments (Storybook, component tests).
 */
contextBridge.exposeInMainWorld('appConstants', {
  ...BUILD_INFO,
  platform: process.platform,
  electronVersion: process.versions.electron ?? 'unknown',
  chromeVersion: process.versions.chrome ?? 'unknown',
  nodeVersion: process.versions.node,
} satisfies AppConstants);
