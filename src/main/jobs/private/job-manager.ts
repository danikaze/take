import { randomUUID } from 'node:crypto';

import { ACTIVE_JOB_STATUSES, isStructuralJob } from '@shared/jobs';
import type { Job, JobInputs, JobOf, JobSpecs, JobType } from '@shared/jobs';
import { createEmitter } from '@shared/utils/emitter';
import type { Unsubscribe } from '@shared/utils/emitter';

import { defaultOutputPath } from './output-path';

/**
 * The job manager's events: `changed` carries a job's FULL new snapshot
 * (never a delta — idempotent and order-tolerant for the IPC mirror, see
 * roadmap 5.2), `removed` the id of a job that left the list.
 */
export type JobManagerEvents = {
  /** A job was created or its state changed; the payload is its new snapshot. */
  changed: Job;
  /** A job was discarded or dismissed; the payload is its id. */
  removed: string;
};

/** Options of {@link createJobManager}. */
export type JobManagerOptions = {
  /**
   * Jobs to start with — a restored session (roadmap "Known TODOs") or a
   * seed. A job restored as `queued`/`running` comes back `pending`: nothing
   * was running when the manager didn't exist.
   */
  initialJobs?: readonly Job[];
  /**
   * Id generator for jobs and runs. Defaults to `crypto.randomUUID()` — ids
   * must stay unique across restarts (never a counter), since the list is
   * persisted later. Injectable for deterministic tests.
   */
  newId?: () => string;
};

/**
 * The main process's job manager — roadmap 5.1 B, in its first shape: it
 * OWNS the job list and its transitions, and nothing more yet. No process
 * runs: a job set to run stays `running` until cancelled (the ffmpeg library
 * arrives later and completes them), the queue is SERIAL (one run at a
 * time; parallelism is deferred — it brings dependencies between jobs), and
 * the output planning check, conflict results and quit drain wait for
 * execution to exist.
 *
 * What it does enforce is the jobs-versus-runs rule (roadmap 5.4): a RUN is
 * the unit that executes. Extract jobs run alone; structural jobs on the same
 * source run together — Run now on one starts its waiting siblings, Retry on
 * one recompiles the group, Cancel on one cancels the run and returns every
 * job in it to `pending`.
 */
export type JobManager = {
  /**
   * Every job, oldest first (queue order).
   *
   * @returns The current job snapshots.
   */
  list(): readonly Job[];
  /**
   * Adds a `pending` job, deriving its default output path (roadmap 5.5).
   * IDEMPOTENT for structural jobs: when an active (pending/queued/running)
   * job already stages the same change — the same stream removed from, or
   * the same file added to, the same source — that job is returned instead
   * and nothing is emitted. Main owns the list, so main is where "one staged
   * change per stream" is guaranteed, whoever asks and however fast (two
   * quick clicks race the mirror). Extract jobs are never deduplicated.
   *
   * @typeParam T - The job type.
   * @param type - The job type.
   * @param spec - What the job operates on, minus the derived output path.
   * @returns The created job — or the active job already staging that change.
   */
  create<T extends JobType>(type: T, spec: JobSpecs[T]): JobOf<T>;
  /**
   * Runs a `pending` or `failed` job — `running` when nothing runs, else
   * `queued` — together with its run group (waiting structural siblings on
   * the same source). Any other status is a no-op.
   *
   * @param id - The job to run.
   */
  run(id: string): void;
  /** Runs every `pending` job, oldest first ("Run all"). */
  runAll(): void;
  /**
   * Cancels a `queued`/`running` job's WHOLE run: every job in it returns to
   * `pending`, and the oldest queued run is promoted. Any other status — or
   * an id that already finished — is a no-op.
   *
   * @param id - The job to cancel.
   */
  cancel(id: string): void;
  /**
   * Removes a job from the list — un-staging a pending intent, or dismissing
   * a finished card. A `queued`/`running` job is cancelled first (its run
   * with it).
   *
   * @param id - The job to remove.
   */
  discard(id: string): void;
  /** Removes every `done` job ("Clear finished"); failed ones stay. */
  dismissDone(): void;
  /**
   * Listens for {@link JobManagerEvents}.
   *
   * @typeParam K - The event name.
   * @param name - The event.
   * @param listener - Called with each payload.
   * @returns A function that stops listening.
   */
  on<K extends keyof JobManagerEvents>(
    name: K,
    listener: (payload: JobManagerEvents[K]) => void
  ): Unsubscribe;
};

/** Whether a job is waiting to be run (a Run/Retry target). */
function isRunnable(job: Job): boolean {
  return job.status === 'pending' || job.status === 'failed';
}

/**
 * What makes two structural jobs "the same change": the stream removed
 * from, or the file added to, one source. `undefined` for the other types —
 * extracting a stream twice is a legitimate intent. Keyed with `JSON.stringify`
 * over a tuple rather than a hand-joined string, so a `:` inside a real path
 * can never be misread as a field separator. The `default` case is a
 * compile-time exhaustiveness check (like `OUTPUT_PATH_DERIVERS`'s mapped
 * type): a new {@link JobType} with no case here fails to typecheck instead
 * of silently never deduplicating.
 */
function stagingKey<T extends JobType>(
  type: T,
  spec: JobSpecs[T]
): string | undefined {
  const jobType = type as JobType;
  switch (jobType) {
    case 'remove-stream': {
      const { source, stream } = spec as JobSpecs['remove-stream'];
      return JSON.stringify(['remove', source.path, stream.index]);
    }
    case 'add-stream': {
      const { source, file } = spec as JobSpecs['add-stream'];
      return JSON.stringify(['add', source.path, file.path]);
    }
    case 'extract-stream':
      return undefined;
    default:
      return jobType satisfies never;
  }
}

/** A restored `queued`/`running` job comes back `pending` (see {@link JobManagerOptions}). */
function restored(job: Job): Job {
  if (job.status !== 'queued' && job.status !== 'running') return job;
  return { ...job, status: 'pending', runId: undefined, progress: undefined };
}

/**
 * Creates a {@link JobManager}.
 *
 * @param options - {@link JobManagerOptions}.
 * @returns The manager, with `options.initialJobs` loaded.
 * @example
 * ```ts
 * const jobs = createJobManager();
 * jobs.on('changed', (job) => sendToRenderer('jobs.changed', job));
 * const job = jobs.create('extract-stream', { source, stream });
 * jobs.run(job.id);
 * ```
 */
export function createJobManager(options: JobManagerOptions = {}): JobManager {
  const newId = options.newId ?? randomUUID;
  const emitter = createEmitter<JobManagerEvents>();
  let jobs: readonly Job[] = (options.initialJobs ?? []).map(restored);

  const find = (id: string): Job | undefined =>
    jobs.find((job) => job.id === id);

  const hasRunning = (): boolean =>
    jobs.some((job) => job.status === 'running');

  /**
   * Run ids currently `queued`, oldest first — the actual order runs were
   * queued in, which needn't match job creation order (a job created earlier
   * can be run later than one created after it). {@link promote} and
   * {@link cancel} keep this in sync with the `queued` jobs in `jobs`.
   */
  const queuedRunOrder: string[] = [];

  /** Replaces the jobs `patch` selects with their patched snapshots, emitting each. */
  function patchWhere(
    matches: (job: Job) => boolean,
    patch: Partial<
      Pick<Job, 'status' | 'runId' | 'progress' | 'error' | 'log' | 'result'>
    >
  ): void {
    const changed: Job[] = [];
    jobs = jobs.map((job) => {
      if (!matches(job)) return job;
      const next = { ...job, ...patch } as Job;
      changed.push(next);
      return next;
    });
    for (const job of changed) emitter.emit('changed', job);
  }

  /**
   * The jobs that run together with `job`: itself, plus — for a structural
   * job — its WAITING structural siblings on the same source. Siblings
   * already queued or running stay in their own run.
   */
  function runGroup(job: Job): readonly Job[] {
    if (!isStructuralJob(job)) return [job];
    return jobs.filter(
      (candidate) =>
        isStructuralJob(candidate) &&
        candidate.input.source.path === job.input.source.path &&
        isRunnable(candidate)
    );
  }

  /** Starts the oldest queued run (by actual queuing order) while the (single) slot is free. */
  function promote(): void {
    if (hasRunning()) return;
    const runId = queuedRunOrder.shift();
    if (runId === undefined) return;
    patchWhere((job) => job.runId === runId, { status: 'running' });
  }

  function remove(id: string): void {
    if (!find(id)) return;
    jobs = jobs.filter((job) => job.id !== id);
    emitter.emit('removed', id);
  }

  const manager: JobManager = {
    list: () => jobs,

    create(type, spec) {
      const key = stagingKey(type, spec);
      const existing =
        key === undefined
          ? undefined
          : jobs.find(
              (job) =>
                ACTIVE_JOB_STATUSES.includes(job.status) &&
                stagingKey(job.type, job.input) === key
            );
      if (existing) return existing as JobOf<typeof type>;
      const input = {
        ...spec,
        outputPath: defaultOutputPath(type, spec),
      } as JobInputs[typeof type];
      const job: JobOf<typeof type> = {
        id: newId(),
        type,
        status: 'pending',
        input,
      };
      jobs = [...jobs, job as Job];
      emitter.emit('changed', job as Job);
      return job;
    },

    run(id) {
      const job = find(id);
      if (!job || !isRunnable(job)) return;
      const ids = new Set(runGroup(job).map((member) => member.id));
      const runId = newId();
      const queued = hasRunning();
      if (queued) queuedRunOrder.push(runId);
      patchWhere((candidate) => ids.has(candidate.id), {
        status: queued ? 'queued' : 'running',
        runId,
        progress: undefined,
        error: undefined,
        log: undefined,
        result: undefined,
      });
    },

    runAll() {
      // Snapshot the ids: running one job may take its siblings along, so
      // re-check each job's status as we go.
      const pendingIds = jobs
        .filter((job) => job.status === 'pending')
        .map((job) => job.id);
      for (const id of pendingIds) {
        if (find(id)?.status !== 'pending') continue;
        manager.run(id);
      }
    },

    cancel(id) {
      const job = find(id);
      if (!job || (job.status !== 'queued' && job.status !== 'running')) {
        return;
      }
      if (job.runId !== undefined) {
        const index = queuedRunOrder.indexOf(job.runId);
        if (index !== -1) queuedRunOrder.splice(index, 1);
      }
      patchWhere((candidate) => candidate.runId === job.runId, {
        status: 'pending',
        runId: undefined,
        progress: undefined,
      });
      promote();
    },

    discard(id) {
      manager.cancel(id);
      remove(id);
    },

    dismissDone() {
      const done = jobs.filter((job) => job.status === 'done');
      for (const job of done) remove(job.id);
    },

    on: (name, listener) => emitter.on(name, listener),
  };

  return manager;
}
