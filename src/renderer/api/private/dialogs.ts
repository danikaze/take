import type { AppApi } from '@shared/api';

import { bridge } from './bridge';

/**
 * Renderer-facing wrappers over the `dialogs` API namespace (contract in
 * `src/shared/api/dialogs.ts`). One-line forwards to the preload bridge;
 * only `state/workspace.ts` calls them (state is the only caller of the API
 * — see AGENTS.md "State management").
 */

export const showOpenMediaDialog: AppApi['dialogs']['openMedia'] = () =>
  bridge().dialogs.openMedia();

export const showAddStreamDialog: AppApi['dialogs']['chooseInputFile'] = () =>
  bridge().dialogs.chooseInputFile();

export const showCacheFolderDialog: AppApi['dialogs']['chooseCacheFolder'] =
  () => bridge().dialogs.chooseCacheFolder();
