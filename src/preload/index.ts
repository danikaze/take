import { createApiBridge } from '../shared/api';
import { contextBridge, ipcRenderer } from 'electron';

/**
 * Exposes the typed application API to the renderer as `window.appApi`.
 *
 * Only methods allowlisted in `API_METHOD_NAMES` (src/shared/api.ts) are
 * bridged; `ipcRenderer` itself is never exposed to the page.
 */
contextBridge.exposeInMainWorld(
  'appApi',
  createApiBridge((channel, ...args) => ipcRenderer.invoke(channel, ...args))
);
