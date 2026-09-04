/**
 * Typed application API for React components.
 *
 * Components import plain async functions from this module and never touch
 * IPC, channels, or `window.appApi` directly:
 *
 *   const info = await getAppInfo()
 *
 * Each export simply forwards to the preload bridge, so the signatures here
 * are always the ones declared in `src/shared/api`. The wrappers live in one
 * `private/<namespace>.ts` per API namespace (mirroring
 * `src/shared/api/<namespace>.ts`), all re-exported flat from this index.
 */
export { getAppInfo, ping } from './private/app';
export { getAllSettings, setSetting } from './private/settings';
