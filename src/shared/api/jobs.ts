/**
 * Contract of the `jobs` API namespace: the renderer's window onto the main
 * process's job manager (`src/main/jobs`, roadmap 5.1 B) — methods that
 * create and drive jobs, and the push events that mirror every change back
 * (roadmap 5.2/5.3). Main OWNS the list; the renderer's `state/jobs.ts`
 * mirrors it. Implementations live in `src/main/api/jobs.ts`.
 */
import type { Job, JobOf, JobSpecs, JobType } from '@shared/jobs';

/** Methods of the `jobs` namespace: create and drive the main-owned jobs. */
export type JobsApiNamespace = {
  /**
   * Every job, oldest first (queue order) — the mirror's hydration (see
   * `loadJobs` in `state/jobs.ts`).
   */
  list(): Promise<readonly Job[]>;
  /**
   * Creates a `pending` job; main derives its output path (roadmap 5.5).
   * Rejects an unknown type or a malformed spec — IPC arguments are
   * untrusted (`isJobType`/`isJobSpec`).
   *
   * @typeParam T - The job type.
   */
  create<T extends JobType>(type: T, spec: JobSpecs[T]): Promise<JobOf<T>>;
  /** Runs a `pending`/`failed` job together with its run group (Run now, Retry). */
  run(id: string): Promise<void>;
  /** Runs every `pending` job, oldest first (Run all). */
  runAll(): Promise<void>;
  /** Cancels a `queued`/`running` job's WHOLE run back to `pending`. */
  cancel(id: string): Promise<void>;
  /** Removes a job: Discard on a pending intent, Dismiss on a finished card. */
  discard(id: string): Promise<void>;
  /** Removes every `done` job (Clear finished); failed ones stay. */
  dismissDone(): Promise<void>;
};

/**
 * The `jobs` slice of the bridged-method allowlist, aggregated into
 * `API_METHOD_NAMES` in `./index`. The `satisfies` clause catches a
 * misspelled or non-existent method name.
 */
export const JOBS_METHOD_NAMES = [
  'list',
  'create',
  'run',
  'runAll',
  'cancel',
  'discard',
  'dismissDone',
] as const satisfies readonly (keyof JobsApiNamespace & string)[];

/**
 * The `jobs` namespace's push events (main → renderer; see "Adding an API
 * event" in AGENTS.md). Payloads are FULL snapshots, never deltas: applying
 * them is idempotent and order-tolerant, so the renderer subscribes first
 * and hydrates from `list()` second without a gap.
 */
export type JobsApiEvents = {
  /** A job was created or changed — its complete new snapshot. */
  'jobs.changed': Job;
  /** A job left the list (discarded or dismissed). */
  'jobs.removed': { id: string };
};

/**
 * The `jobs` slice of the bridged-event allowlist, aggregated into
 * `API_EVENT_NAMES` in `./index`.
 */
export const JOBS_EVENT_NAMES = [
  'jobs.changed',
  'jobs.removed',
] as const satisfies readonly (keyof JobsApiEvents)[];
