/**
 * Contract of the `jobs` API namespace: the renderer's window onto the main
 * process's job manager (`src/main/jobs`, roadmap 5.1 B) — methods that
 * create and drive jobs and their runs, and the push events that mirror
 * every change back (roadmap 5.2/5.3/5.12). Main OWNS both lists; the
 * renderer's `state/jobs.ts` mirrors them. Implementations live in
 * `src/main/api/jobs.ts`.
 */
import type {
  Job,
  JobOf,
  JobSpecs,
  JobType,
  PendingJobChange,
  Run,
} from '@shared/jobs';
import type { SubtitleCue } from '@shared/media';

/** Methods of the `jobs` namespace: create and drive the main-owned jobs and runs. */
export type JobsApiNamespace = {
  /**
   * Every job, oldest first (queue order) — the mirror's hydration (see
   * `loadJobs` in `state/jobs.ts`).
   */
  list(): Promise<readonly Job[]>;
  /** Every run, oldest first — the mirror's hydration, next to `list`. */
  runs(): Promise<readonly Run[]>;
  /**
   * Creates a `pending` job; main derives its output path (roadmap 5.5) and
   * compiles it into a planned run. Rejects an unknown type or a malformed
   * spec — IPC arguments are untrusted (`isJobType`/`isJobSpec`).
   *
   * @typeParam T - The job type.
   */
  create<T extends JobType>(type: T, spec: JobSpecs[T]): Promise<JobOf<T>>;
  /** Saves the cue snapshot on an existing pending subtitle addition. */
  updateSubtitleCues(
    jobId: string,
    cues: readonly SubtitleCue[] | undefined
  ): Promise<void>;
  /** Admits a `planned` run (Run now), or re-plans and admits a `failed` one (Retry). */
  run(runId: string): Promise<void>;
  /**
   * Runs a pending job's own group alone ("Run only this"): the jobs sharing
   * its output split into a run of their own and start; the rest of its
   * planned run stays planned.
   */
  runOnly(jobId: string): Promise<void>;
  /** Admits every `planned` run, oldest first (Run all). */
  runAll(): Promise<void>;
  /** Cancels a `queued`/`running` run: its jobs return to pending, re-planned. */
  cancel(runId: string): Promise<void>;
  /** Removes a job: Discard on a pending intent (its run is cancelled first when active). */
  discard(jobId: string): Promise<void>;
  /** Discards one planned run, or all planned runs when no ID is supplied. */
  discardPlanned(runId?: string): Promise<void>;
  /** Atomically restores pending jobs if their expected revisions still match. */
  restorePending(changes: readonly PendingJobChange[]): Promise<boolean>;
  /** Removes a finished (`done`/`failed`) run with its jobs (Dismiss). */
  dismiss(runId: string): Promise<void>;
  /** Removes every `done` run with its jobs (Clear finished); failed ones stay. */
  dismissDone(): Promise<void>;
};

/**
 * The `jobs` slice of the bridged-method allowlist, aggregated into
 * `API_METHOD_NAMES` in `./index`. The `satisfies` clause catches a
 * misspelled or non-existent method name.
 */
export const JOBS_METHOD_NAMES = [
  'list',
  'runs',
  'create',
  'updateSubtitleCues',
  'run',
  'runOnly',
  'runAll',
  'cancel',
  'discard',
  'discardPlanned',
  'restorePending',
  'dismiss',
  'dismissDone',
] as const satisfies readonly (keyof JobsApiNamespace & string)[];

/**
 * The `jobs` namespace's push events (main → renderer; see "Adding an API
 * event" in AGENTS.md). Payloads are FULL snapshots, never deltas: applying
 * them is idempotent and order-tolerant, so the renderer subscribes first
 * and hydrates from `list()`/`runs()` second without a gap.
 */
export type JobsApiEvents = {
  /** One-shot request after all completed job snapshots have arrived. */
  'jobs.openOutput': { source: string; path: string };
  /** A job was created or changed — its complete new snapshot. */
  'jobs.changed': Job;
  /** A job left the list (discarded or dismissed with its run). */
  'jobs.removed': { id: string };
  /** Oldest-first order after restoring jobs at their prior positions. */
  'jobs.order': readonly string[];
  /** A run was planned or changed — its complete new snapshot. */
  'jobs.runChanged': Run;
  /** A run left the list (its jobs re-planned elsewhere, or dismissed). */
  'jobs.runRemoved': { id: string };
};

/**
 * The `jobs` slice of the bridged-event allowlist, aggregated into
 * `API_EVENT_NAMES` in `./index`.
 */
export const JOBS_EVENT_NAMES = [
  'jobs.openOutput',
  'jobs.changed',
  'jobs.removed',
  'jobs.order',
  'jobs.runChanged',
  'jobs.runRemoved',
] as const satisfies readonly (keyof JobsApiEvents)[];
