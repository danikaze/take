import type { AppApi } from '@shared/api';

import { bridge } from './bridge';

/**
 * Renderer-facing wrappers over the `jobs` API namespace (contract in
 * `src/shared/api/jobs.ts`). Each is a one-line forward to the preload
 * bridge; only `state/jobs.ts` calls them (state is the only caller of the
 * API — see AGENTS.md "State management"). Results arrive as `jobs.*` push
 * events (see `./events`), not as return values — except `list` (the
 * hydration) and `create` (the created job).
 */

export const listJobs: AppApi['jobs']['list'] = () => bridge().jobs.list();
export const createJob: AppApi['jobs']['create'] = (type, spec) =>
  bridge().jobs.create(type, spec);
export const runJob: AppApi['jobs']['run'] = (id) => bridge().jobs.run(id);
export const runAllJobs: AppApi['jobs']['runAll'] = () =>
  bridge().jobs.runAll();
export const cancelJob: AppApi['jobs']['cancel'] = (id) =>
  bridge().jobs.cancel(id);
export const discardJob: AppApi['jobs']['discard'] = (id) =>
  bridge().jobs.discard(id);
export const dismissDoneJobs: AppApi['jobs']['dismissDone'] = () =>
  bridge().jobs.dismissDone();
