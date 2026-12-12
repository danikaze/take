import type { AppApi } from '@shared/api';

import { bridge } from './bridge';

/**
 * Renderer-facing wrappers over the `jobs` API namespace (contract in
 * `src/shared/api/jobs.ts`). Each is a one-line forward to the preload
 * bridge; only `state/jobs.ts` calls them (state is the only caller of the
 * API — see AGENTS.md "State management"). Results arrive as `jobs.*` push
 * events (see `./events`), not as return values — except `list`/`runs`
 * (the hydration) and `create` (the created job).
 */

export const listJobs: AppApi['jobs']['list'] = () => bridge().jobs.list();
export const listRuns: AppApi['jobs']['runs'] = () => bridge().jobs.runs();
export const createJob: AppApi['jobs']['create'] = (type, spec) =>
  bridge().jobs.create(type, spec);
export const updateSubtitleCues: AppApi['jobs']['updateSubtitleCues'] = (
  jobId,
  cues
) => bridge().jobs.updateSubtitleCues(jobId, cues);
export const startRun: AppApi['jobs']['run'] = (runId) =>
  bridge().jobs.run(runId);
export const runJobAlone: AppApi['jobs']['runOnly'] = (jobId) =>
  bridge().jobs.runOnly(jobId);
export const runAllJobs: AppApi['jobs']['runAll'] = () =>
  bridge().jobs.runAll();
export const cancelRun: AppApi['jobs']['cancel'] = (runId) =>
  bridge().jobs.cancel(runId);
export const discardJob: AppApi['jobs']['discard'] = (jobId) =>
  bridge().jobs.discard(jobId);
export const discardPlannedRuns: AppApi['jobs']['discardPlanned'] = (runId) =>
  bridge().jobs.discardPlanned(runId);
export const restorePendingJobs: AppApi['jobs']['restorePending'] = (changes) =>
  bridge().jobs.restorePending(changes);
export const dismissRun: AppApi['jobs']['dismiss'] = (runId) =>
  bridge().jobs.dismiss(runId);
export const dismissDoneRuns: AppApi['jobs']['dismissDone'] = () =>
  bridge().jobs.dismissDone();
