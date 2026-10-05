import type { AppApi } from '@shared/api';

import { bridge } from './bridge';

/**
 * Renderer-facing wrappers over the `logs` API namespace (contract in
 * `src/shared/api/logs.ts`). Each is a one-line forward to the preload
 * bridge; only `state/logs.ts` calls them (state is the only caller of the
 * API — see AGENTS.md "State management"). New entries also arrive as the
 * `logs.added` push event (see `./events`).
 */

export const listLogEntries: AppApi['logs']['list'] = () =>
  bridge().logs.list();
export const writeLogEntry: AppApi['logs']['write'] = (level, message) =>
  bridge().logs.write(level, message);
export const showLogsFolder: AppApi['logs']['showFolder'] = () =>
  bridge().logs.showFolder();
