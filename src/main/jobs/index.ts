/**
 * The main process's job manager (roadmap 5.1 B): owns the jobs, the runs
 * that group them (the compiler — `compileRuns` + `planRun`, roadmap 5.12)
 * and execute them through layer A (`src/main/ffmpeg`), with progress and
 * log on the run snapshots and a quit drain. `electron`-free by rule
 * (enforced by eslint) so vitest can load it; the IPC adapter in
 * `src/main/api/jobs.ts` is what wires it to the renderer and to the binary
 * resolver.
 */
export { compileRuns } from './private/compile-runs';
export type { PlannedGroup } from './private/compile-runs';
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
export { convertSubtitleToUtf8 } from './private/subtitle-encoding';
export { planRun } from './private/plan-run';
export type { Unsubscribe } from '@shared/utils/emitter';
