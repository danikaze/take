import { API_METHOD_NAMES, apiChannel } from '../shared/api';
import type { AppApi } from '../shared/api';
import { app, ipcMain } from 'electron';

/**
 * Implementations of every renderer-callable API method.
 *
 * Typing this object as `AppApi` guarantees the implementations stay in sync
 * with the contract in `src/shared/api.ts` — a missing or mistyped handler is
 * a compile error.
 */
const handlers: AppApi = {
  async ping(message) {
    return { echoed: message, receivedAt: new Date().toISOString() };
  },

  async getAppInfo() {
    return {
      appVersion: app.getVersion(),
      electronVersion: process.versions.electron ?? 'unknown',
      chromeVersion: process.versions.chrome ?? 'unknown',
      nodeVersion: process.versions.node,
      platform: process.platform,
    };
  },
};

/** Registers one `ipcMain.handle` per allowlisted API method. */
export function registerAppApi(): void {
  for (const name of API_METHOD_NAMES) {
    const handler = handlers[name] as (...args: unknown[]) => Promise<unknown>;
    ipcMain.handle(apiChannel(name), (_event, ...args: unknown[]) =>
      handler(...args)
    );
  }
}
