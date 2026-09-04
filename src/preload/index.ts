import { contextBridge, ipcRenderer } from 'electron';

import { createApiBridge } from '@shared/api';
import type { AppConstants } from '@shared/api';

import { BUILD_INFO } from './build-info';

/**
 * Exposes the typed application API to the renderer as `window.appApi`.
 *
 * Only methods allowlisted in `API_METHOD_NAMES` (src/shared/api) are
 * bridged; `ipcRenderer` itself is never exposed to the page.
 */
contextBridge.exposeInMainWorld(
  'appApi',
  createApiBridge((channel, ...args) => ipcRenderer.invoke(channel, ...args))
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
