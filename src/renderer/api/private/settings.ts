import type { AppApi } from '@shared/api';

import { bridge } from './bridge';

/**
 * Renderer-facing wrappers over the `settings` API namespace (contract in
 * `src/shared/api/settings.ts`). Each is a one-line forward to the preload
 * bridge; only `state/settings.ts` calls them (state is the only caller of
 * the API — see AGENTS.md "State management").
 */

export const getAllSettings: AppApi['settings']['getAll'] = () =>
  bridge().settings.getAll();
export const setSetting: AppApi['settings']['set'] = (key, value) =>
  bridge().settings.set(key, value);
export const showCacheFolder: AppApi['settings']['showCacheFolder'] = () =>
  bridge().settings.showCacheFolder();
export const getCacheFolder: AppApi['settings']['getCacheFolder'] = () =>
  bridge().settings.getCacheFolder();
