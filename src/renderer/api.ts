import type { AppApi } from '@shared/api';

/**
 * Typed application API for React components.
 *
 * Components import plain async functions from this module and never touch
 * IPC, channels, or `window.appApi` directly:
 *
 *   const info = await getAppInfo()
 *
 * Each export simply forwards to the preload bridge, so the signatures here
 * are always the ones declared in `src/shared/api.ts`.
 */

function bridge(): AppApi {
  if (!window.appApi) {
    throw new Error(
      'window.appApi is not available — was the preload script loaded?'
    );
  }
  return window.appApi;
}

export const ping: AppApi['ping'] = (message) => bridge().ping(message);
export const getAppInfo: AppApi['getAppInfo'] = () => bridge().getAppInfo();
