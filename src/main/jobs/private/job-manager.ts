import { randomUUID } from 'node:crypto';

import {
  buildRunArgs,
  executeRun,
  formatCommand,
  isFfmpegError,
} from '@main/ffmpeg';
import type {
  ExecuteRunOptions,
  ExecuteRunResult,
  RunPlan,
} from '@main/ffmpeg';
import type { BinaryPaths } from '@shared/api';
import { ACTIVE_JOB_STATUSES, isStructuralJob } from '@shared/jobs';
import type {
  Job,
  JobError,
  JobInputs,
  JobOf,
  JobProgress,
  JobSpecs,
  JobType,
} from '@shared/jobs';
import type { Milliseconds, Seconds } from '@shared/types';
import { createEmitter } from '@shared/utils/emitter';
import type { Unsubscribe } from '@shared/utils/emitter';

import { defaultOutputPath } from './output-path';
import { planRun } from './plan-run';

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

/** The binary a run spawns, resolved right before it starts. */
export type RunBinaries = Pick<BinaryPaths, 'ffmpeg'>;

/**
 * The operation behind a run — layer A's `executeRun` in the app, a
 * controllable fake in the manager's tests.
 */
export type RunExecutor = (
  binaries: RunBinaries,
  plan: RunPlan,
  options: ExecuteRunOptions
) => Promise<ExecuteRunResult>;

/** Options of {@link createJobManager}. */
export type JobManagerOptions = {
  /**
   * Resolves the ffmpeg to spawn, asked right before EACH run (roadmap
   * 4.3's re-probe-before-each-job): `undefined` when none resolves, which
   * fails the run with `binary-missing` instead of spawning nothing.
   */
  binaries: () => Promise<RunBinaries | undefined>;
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
  /** The operation a run executes. Defaults to layer A's `executeRun`; tests inject a fake. */
  execute?: RunExecutor;
  /** The clock behind `elapsed`. Defaults to `Date.now`. */
  now?: () => number;
};

/**
 * The main process's job manager — roadmap 5.1 B: it OWNS the job list, its
 * transitions, and the runs that execute them. The queue is SERIAL (one run
 * at a time; parallelism is deferred — it brings dependencies between
 * jobs); the output planning check and conflict results wait for roadmap
 * 5.5's dialog.
 *
 * It enforces the jobs-versus-runs rule (roadmap 5.4): a RUN is the unit
 * that executes. Extract jobs run alone; structural jobs on the same source
 * run together — Run now on one starts its waiting siblings, Retry on one
 * recompiles the group, Cancel on one cancels the run and returns every
 * job in it to `pending`. A run that starts resolves the binary, plans its
 * command (`planRun` → `buildRunArgs`; the jobs show it through
 * `formatCommand`), spawns it through the executor with one
 * `AbortController`, fans its progress and log out to every job of the
 * run — coalesced to a few updates a second, the log a bounded tail — and
 * finishes them `done` (with each output's size and the elapsed time) or
 * `failed` (with the error). Quit drains the runs (roadmap 5.8):
 * {@link JobManager.drain} cancels every run and resolves once each has
 * settled — their partial outputs deleted by the operation.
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
   * Cancels a `queued`/`running` job's WHOLE run: its process is aborted,
   * every job in it returns to `pending`, and the oldest queued run is
   * promoted. Any other status — or an id that already finished — is a
   * no-op.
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
   * Whether any run is executing (or about to) — what the quit drain checks
   * before holding the quit.
   *
   * @returns `true` while a run has a process, or is resolving its binary.
   */
  hasActiveRuns(): boolean;
  /**
   * Cancels every active run and resolves once each has settled — the
   * quit drain (roadmap 5.8): milliseconds, since a cancellation is awaited,
   * never a completion. The jobs keep their `running` status; nothing is
   * persisted yet.
   *
   * @returns Resolves when no run has a process any more.
   */
  drain(): Promise<void>;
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

/**
 * How often a running run's progress and log reach its jobs' snapshots —
 * and, through the events, the renderer. ffmpeg reports progress several
 * times a second and logs line by line; a full snapshot per line would
 * flood IPC for nothing the eye can follow.
 */
export const RUN_UPDATE_INTERVAL: Milliseconds = 250;

/** How many trailing log lines a job snapshot keeps (a two-hour remux prints thousands). */
export const LOG_TAIL_LINES = 200;

/** The excerpt of a run that found no ffmpeg to spawn. */
export const NO_FFMPEG_EXCERPT =
  'No ffmpeg binary resolves (Settings → Advanced)';

/** The fields a run patches on its jobs. */
type RunPatch = Partial<
  Pick<
    Job,
    | 'status'
    | 'runId'
    | 'progress'
    | 'error'
    | 'log'
    | 'result'
    | 'command'
    | 'elapsed'
  >
>;

/** A run with a process (or about to have one): its abort handle and its settle promise. */
type ActiveRun = {
  /** Aborting it stops the process (the operation's graceful `q`). */
  controller: AbortController;
  /** Resolves once the run's execution settled, however it ended. */
  settled: Promise<void>;
};

/** What {@link createRunUpdates} returns. */
type RunUpdates = {
  /** Records the latest progress; flushed on the next tick. */
  progress(update: JobProgress): void;
  /** Appends a log line to the bounded tail; flushed on the next tick. */
  log(line: string): void;
  /** Applies what is pending now — before the run's final patch. */
  flush(): void;
  /** Drops what is pending and the tick — the run was cancelled. */
  stop(): void;
};

/**
 * Coalesces a run's progress and log into one patch every
 * {@link RUN_UPDATE_INTERVAL}: the latest progress and the last
 * {@link LOG_TAIL_LINES} lines, applied together.
 */
function createRunUpdates(apply: (patch: RunPatch) => void): RunUpdates {
  let progress: JobProgress | undefined;
  const tail: string[] = [];
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const clearTick = (): void => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
  };
  const flush = (): void => {
    clearTick();
    if (!dirty) return;
    dirty = false;
    apply({
      ...(progress === undefined ? {} : { progress }),
      ...(tail.length === 0 ? {} : { log: tail.join('\n') }),
    });
  };
  const schedule = (): void => {
    dirty = true;
    if (timer !== undefined) return;
    timer = setTimeout(flush, RUN_UPDATE_INTERVAL);
  };

  return {
    progress(update) {
      progress = update;
      schedule();
    },
    log(line) {
      tail.push(line);
      if (tail.length > LOG_TAIL_LINES) {
        tail.shift();
      }
      schedule();
    },
    flush,
    stop() {
      clearTick();
      dirty = false;
    },
  };
}

/** Whether a job is waiting to be run (a Run/Retry target). */
function isRunnable(job: Job): boolean {
  return job.status === 'pending' || job.status === 'failed';
}

/** The message of any thrown value, for a failed run's excerpt. */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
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
 * const jobs = createJobManager({ binaries: () => resolver.currentFfmpeg() });
 * jobs.on('changed', (job) => sendToRenderer('jobs.changed', job));
 * const job = jobs.create('extract-stream', { source, stream });
 * jobs.run(job.id);
 * ```
 */
export function createJobManager(options: JobManagerOptions): JobManager {
  const { binaries } = options;
  const newId = options.newId ?? randomUUID;
  const execute = options.execute ?? executeRun;
  const now = options.now ?? Date.now;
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

  /** The runs with a process, by run id (see {@link ActiveRun}). */
  const activeRuns = new Map<string, ActiveRun>();

  /** Replaces the jobs `patch` selects with their patched snapshots, emitting each. */
  function patchWhere(
    matches: (job: Job) => boolean,
    patch: RunPatch | ((job: Job) => RunPatch)
  ): void {
    const changed: Job[] = [];
    jobs = jobs.map((job) => {
      if (!matches(job)) return job;
      const fields = typeof patch === 'function' ? patch(job) : patch;
      const next = { ...job, ...fields } as Job;
      changed.push(next);
      return next;
    });
    for (const job of changed) emitter.emit('changed', job);
  }

  /**
   * Patches the jobs STILL running under `runId`: a cancel returned them to
   * `pending` without a run id, and a re-run gave them a new one, so a
   * run's late progress or completion can never touch a job that moved on.
   */
  function patchRun(
    runId: string,
    patch: RunPatch | ((job: Job) => RunPatch)
  ): void {
    patchWhere((job) => job.runId === runId && job.status === 'running', patch);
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

  /** Ends a run: its final patch (plus the elapsed time), then the next queued run. */
  function finishRun(
    runId: string,
    startedAt: number,
    patch: RunPatch | ((job: Job) => RunPatch)
  ): void {
    const elapsed: Seconds = (now() - startedAt) / 1000;
    patchRun(runId, (job) => ({
      ...(typeof patch === 'function' ? patch(job) : patch),
      elapsed,
    }));
    promote();
  }

  /**
   * Executes one run: resolves the binary, plans the command, spawns it,
   * fans progress and log out, finishes the jobs. Every outcome is handled
   * here — a cancellation leaves the jobs as {@link cancel} put them.
   */
  async function executeRunJobs(
    runId: string,
    controller: AbortController
  ): Promise<void> {
    const startedAt = now();
    const fail = (error: JobError): void => {
      finishRun(runId, startedAt, { status: 'failed', error });
    };

    const paths = await binaries();
    if (controller.signal.aborted) return;
    if (!paths) {
      fail({ kind: 'binary-missing', excerpt: NO_FFMPEG_EXCERPT });
      return;
    }

    let plan: RunPlan;
    let args: string[];
    try {
      plan = planRun(jobs.filter((job) => job.runId === runId));
      args = buildRunArgs(plan);
    } catch (error) {
      fail({ kind: 'exit', excerpt: errorMessage(error) });
      return;
    }
    patchRun(runId, { command: formatCommand(args) });

    const updates = createRunUpdates((patch) => patchRun(runId, patch));
    let result: ExecuteRunResult;
    try {
      result = await execute(paths, plan, {
        signal: controller.signal,
        onProgress: updates.progress,
        onLog: updates.log,
      });
    } catch (error) {
      updates.stop();
      if (isFfmpegError(error) && error.kind === 'cancelled') return;
      fail({ kind: 'exit', excerpt: errorMessage(error) });
      return;
    }
    updates.flush();
    if (!result.ok) {
      fail(result.error);
      return;
    }
    const sizes = new Map(
      result.value.outputs.map((output) => [output.outputPath, output.size])
    );
    finishRun(runId, startedAt, (job) => {
      const size = sizes.get(job.input.outputPath);
      return {
        status: 'done',
        result: {
          outputPath: job.input.outputPath,
          ...(size === undefined ? {} : { size }),
        },
      };
    });
  }

  /** Registers and starts the run whose jobs just became `running`. */
  function startRun(runId: string): void {
    const controller = new AbortController();
    const active: ActiveRun = { controller, settled: Promise.resolve() };
    activeRuns.set(runId, active);
    active.settled = executeRunJobs(runId, controller)
      .catch((error: unknown) => {
        console.error(`Run ${runId} crashed:`, error);
      })
      .finally(() => {
        if (activeRuns.get(runId) === active) {
          activeRuns.delete(runId);
        }
      });
  }

  /** Starts the oldest queued run (by actual queuing order) while the (single) slot is free. */
  function promote(): void {
    if (hasRunning()) return;
    const runId = queuedRunOrder.shift();
    if (runId === undefined) return;
    patchWhere((job) => job.runId === runId, { status: 'running' });
    startRun(runId);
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
        command: undefined,
        progress: undefined,
        error: undefined,
        log: undefined,
        result: undefined,
        elapsed: undefined,
      });
      if (!queued) startRun(runId);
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
        activeRuns.get(job.runId)?.controller.abort();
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

    hasActiveRuns: () => activeRuns.size > 0,

    async drain() {
      const active = [...activeRuns.values()];
      for (const run of active) run.controller.abort();
      await Promise.allSettled(active.map((run) => run.settled));
    },

    on: (name, listener) => emitter.on(name, listener),
  };

  return manager;
}
