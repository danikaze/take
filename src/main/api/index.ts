import { ipcMain } from 'electron';

import { API_METHOD_NAMES, apiChannel } from '@shared/api';
import type { ApiNamespaceName, AppApi } from '@shared/api';

import { appHandlers } from './app';
import { jobsHandlers } from './jobs';
import { settingsHandlers } from './settings';

/**
 * Implementations of every renderer-callable API method, one module per
 * namespace (`./app`, `./settings`, `./jobs`, …; `./events` is the outbound
 * side every namespace shares). Typing the object as `AppApi`
 * guarantees the implementations stay in sync with the contract in
 * `src/shared/api` — a missing or mistyped handler is a compile error.
 */
const handlers: AppApi = {
  app: appHandlers,
  settings: settingsHandlers,
  jobs: jobsHandlers,
};

/** Registers one `ipcMain.handle` per allowlisted API method. */
export function registerAppApi(): void {
  for (const namespace of Object.keys(API_METHOD_NAMES) as ApiNamespaceName[]) {
    const namespaceHandlers = handlers[namespace] as Record<
      string,
      (...args: unknown[]) => Promise<unknown>
    >;
    for (const method of API_METHOD_NAMES[namespace]) {
      const handler = namespaceHandlers[method] as (
        ...args: unknown[]
      ) => Promise<unknown>;
      ipcMain.handle(apiChannel(namespace, method), (_event, ...args) =>
        handler(...args)
      );
    }
  }
}
