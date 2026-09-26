/**
 * The main process's job manager (roadmap 5.1 B): owns the job list, its
 * transitions, the jobs-versus-runs grouping (5.4) and — since roadmap
 * 5.12's execution wiring — the runs themselves: each one planned from its
 * jobs (`planRun`) and executed through layer A (`src/main/ffmpeg`), with
 * progress and log fanned out to its jobs and a quit drain. `electron`-free
 * by rule (enforced by eslint) so vitest can load it; the IPC adapter in
 * `src/main/api/jobs.ts` is what wires it to the renderer and to the binary
 * resolver.
 */
export {
  createJobManager,
  LOG_TAIL_LINES,
  NO_FFMPEG_EXCERPT,
  RUN_UPDATE_INTERVAL,
} from './private/job-manager';
export type {
  JobManager,
  JobManagerEvents,
  JobManagerOptions,
  RunBinaries,
  RunExecutor,
} from './private/job-manager';
export { planRun } from './private/plan-run';
export type { Unsubscribe } from '@shared/utils/emitter';
