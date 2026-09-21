/**
 * The main process's job manager (roadmap 5.1 B): owns the job list, its
 * transitions, and the jobs-versus-runs grouping (5.4). `electron`-free by
 * rule (enforced by eslint) so vitest can load it; the IPC adapter in
 * `src/main/api/jobs.ts` is what wires it to the renderer — and seeds it
 * with `MOCK_JOBS` for non-packaged runs.
 */
export { createJobManager } from './private/job-manager';
export { MOCK_JOBS } from './private/mock-jobs';
export type {
  JobManager,
  JobManagerEvents,
  JobManagerOptions,
} from './private/job-manager';
export type { Unsubscribe } from '@shared/utils/emitter';
