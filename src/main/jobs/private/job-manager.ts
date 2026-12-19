import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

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
import { log } from '@main/logs';
import type {
  AfterSaveMode,
  BinaryPaths,
  EditedOutputFormat,
} from '@shared/api';
import {
  ACTIVE_JOB_STATUSES,
  isEditableJob,
  isWorkspaceJob,
  isStructuralJob,
  runOnlyGroup,
} from '@shared/jobs';
import type {
  Job,
  JobInputs,
  JobOf,
  JobSpecs,
  JobType,
  PendingJobChange,
  Run,
  RunError,
  RunProgress,
  RunStatus,
} from '@shared/jobs';
import type { SubtitleCue } from '@shared/media';
import type { Milliseconds, Seconds } from '@shared/types';
import { createEmitter } from '@shared/utils/emitter';
import type { Unsubscribe } from '@shared/utils/emitter';
import {
  fileExtension,
  fileStem,
  siblingFilePath,
} from '@shared/utils/file-path';
import { formatJobDuration } from '@shared/utils/format';
import { addedStreamType } from '@shared/utils/stream-file';

import { compileRuns } from './compile-runs';
import { defaultOutputPath, editedOutputPath } from './output-path';
import { planRun } from './plan-run';

function numberedOutputPath(defaultPath: string, suffix: number): string {
  return siblingFilePath(
    defaultPath,
    `${fileStem(defaultPath)}.${suffix}.${fileExtension(defaultPath)}`
  );
}

/**
 * The job manager's events, each carrying a FULL new snapshot or the id of
 * what left (never a delta — idempotent and order-tolerant for the IPC
 * mirror, see roadmap 5.2).
 */
export type JobManagerEvents = {
  /** A job was created or its state changed; the payload is its new snapshot. */
  changed: Job;
  /** A job was discarded or dismissed; the payload is its id. */
  removed: string;
  /** A run was planned or changed; the payload is its new snapshot. */
  runChanged: Run;
  /** A run left the list — re-planned away, or dismissed; the payload is its id. */
  runRemoved: string;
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
  /** Resolve staged file contents only for execution, never for command previews. */
  subtitleBytes?: (id: string) => Uint8Array;
  /**
   * Resolves the ffmpeg to spawn, asked right before EACH run (roadmap
   * 4.3's re-probe-before-each-job): `undefined` when none resolves, which
   * fails the run with `binary-missing` instead of spawning nothing.
   */
  binaries: () => Promise<RunBinaries | undefined>;
  /** Initial format for planned edited copies. */
  editedOutputFormat?: EditedOutputFormat;
  workspaceSignal?: (source: string) => AbortSignal | undefined;
  afterSave?: () => AfterSaveMode;
  openOutput?: (source: string, path: string) => void;
  /**
   * Jobs to start with — a restored session (roadmap "Known TODOs"). A job
   * restored as `queued`/`running` comes back `pending` and is re-planned:
   * nothing was running when the manager didn't exist. Finished jobs keep
   * their status, grouped into runs by their run id (no command or log
   * survives — those aren't persisted).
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
 * The main process's job manager — roadmap 5.1 B: it OWNS the jobs, the
 * runs that group and execute them, and every transition. A RUN is the
 * unit that executes (roadmap 5.4/5.12): the pending jobs are COMPILED into
 * `planned` runs — one per source by default, every output of the source
 * in one ffmpeg pass — each previewing the command it would run, with ids
 * that stay stable as jobs join or leave a group (a regrouped run inherits
 * the id of the planned run it overlaps most). Run now admits a planned
 * run; "Run only this" splits a job's own group (the jobs sharing its
 * output — forced together, since two processes would each write their
 * own edited copy) into a run of its own and admits it; Cancel returns a
 * run's jobs to pending, where the compiler merges them back; Retry
 * re-plans a failed run's jobs and admits them. The queue is SERIAL (one
 * run at a time; parallelism across sources is deferred). The output
 * planning check and conflict results wait for roadmap 5.5's dialog.
 *
 * A run that starts resolves the binary, plans its command (`planRun` →
 * `buildRunArgs`, shown through `formatCommand`), spawns it through the
 * executor with one `AbortController`, keeps its progress and log on the
 * run snapshot — coalesced to a few updates a second, the log a bounded
 * tail — and finishes `done` (each job's output size, the elapsed time)
 * or `failed` (the error). Quit drains the runs (roadmap 5.8):
 * {@link JobManager.drain} cancels every run and resolves once each has
 * settled — their partial outputs deleted by the operation.
 */
export type JobManager = {
  /**
   * Every job, oldest first.
   *
   * @returns The current job snapshots.
   */
  list(): readonly Job[];
  /**
   * Every run, oldest first — planned, executing and finished.
   *
   * @returns The current run snapshots.
   */
  runs(): readonly Run[];
  /** Replans pending edited copies with the selected output format. */
  setEditedOutputFormat(format: EditedOutputFormat): void;
  /**
   * Adds a `pending` job, deriving its default output path (roadmap 5.5)
   * and compiling it into a planned run. IDEMPOTENT for structural jobs:
   * when an active (pending/queued/running) job already stages the same
   * change — the same stream removed from, or the same file added to, the
   * same source — that job is returned instead and nothing is emitted.
   * Main owns the list, so main is where "one staged change per stream" is
   * guaranteed, whoever asks and however fast (two quick clicks race the
   * mirror). Extract jobs are never deduplicated.
   *
   * @typeParam T - The job type.
   * @param type - The job type.
   * @param spec - What the job operates on, minus the derived output path.
   * @returns The created job — or the active job already staging that change.
   */
  create<T extends JobType>(type: T, spec: JobSpecs[T]): JobOf<T>;
  /** Updates an existing subtitle addition while it is still pending. */
  updateSubtitleCues(
    jobId: string,
    cues: readonly SubtitleCue[] | undefined
  ): void;
  /**
   * Admits a `planned` run — `running` when nothing runs, else `queued` —
   * or, for a `failed` run, returns its jobs to pending, re-plans them
   * (whatever waits on the source joins) and admits the result. Any other
   * status, or an unknown id, is a no-op.
   *
   * @param runId - The run to run.
   */
  run(runId: string): void;
  /**
   * Runs a pending job's own group alone: the jobs of its planned run that
   * share its output split into a NEW run, admitted at once; the rest of
   * the planned run stays planned (re-planned without them). When the
   * group is the whole run, this is {@link JobManager.run}.
   *
   * @param jobId - The job to run alone.
   */
  runOnly(jobId: string): void;
  /** Admits every `planned` run, oldest first ("Run all"). */
  runAll(): void;
  /**
   * Cancels a `queued`/`running` run: its process is aborted, every job in
   * it returns to `pending` and is re-planned, and the oldest queued run is
   * promoted. Any other status is a no-op.
   *
   * @param runId - The run to cancel.
   */
  cancel(runId: string): void;
  /**
   * Removes a job — un-staging a pending intent. A job of a `queued`/
   * `running` run cancels that run first (its siblings return to pending).
   * A finished run losing its last job leaves with it.
   *
   * @param jobId - The job to remove.
   */
  discard(jobId: string): void;
  /** Discards one planned run, or all planned runs when no ID is supplied. */
  discardPlanned(runId?: string): void;
  restorePending(changes: readonly PendingJobChange[]): boolean;
  /**
   * Removes a finished (`done`/`failed`) run together with its jobs — the
   * card's Dismiss. Any other status is a no-op.
   *
   * @param runId - The run to remove.
   */
  dismiss(runId: string): void;
  /** Removes every `done` run with its jobs ("Clear finished"); failed ones stay. */
  dismissDone(): void;
  /**
   * Whether any run is executing (or about to) — what the quit drain checks
   * before holding the quit.
   *
   * @returns `true` while a run has a process, or is resolving its binary.
   */
  hasActiveRuns(): boolean;
  /**
   * Cancels every executing run and resolves once each has settled — the
   * quit drain (roadmap 5.8): milliseconds, since a cancellation is
   * awaited, never a completion. The snapshots are left as they are;
   * nothing is persisted yet.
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
 * How often an executing run's progress and log reach its snapshot — and,
 * through the events, the renderer. ffmpeg reports progress several times
 * a second and logs line by line; a full snapshot per line would flood IPC
 * for nothing the eye can follow.
 */
export const RUN_UPDATE_INTERVAL: Milliseconds = 250;

/** How many trailing log lines a run snapshot keeps (a two-hour remux prints thousands). */
export const LOG_TAIL_LINES = 200;

/** The excerpt of a run that found no ffmpeg to spawn. */
export const NO_FFMPEG_EXCERPT =
  'No ffmpeg binary resolves (Settings → FFmpeg)';

/** The fields a transition patches on a job. */
type JobPatch = Partial<
  Pick<Job, 'status' | 'runId' | 'result' | 'workspaceFailure'>
>;

/** The fields a transition patches on a run. */
type RunPatch = Partial<Omit<Run, 'id'>>;

/**
 * One execution of a run. A run id can execute more than once (cancel,
 * then Run now again — the planned run keeps its id), so every patch an
 * execution makes checks it is still the CURRENT attempt of its run and
 * not cancelled: a late settle of a superseded attempt changes nothing.
 */
type RunAttempt = {
  /** The run being executed. */
  runId: string;
  /** Aborting it stops the process (the operation's graceful `q`). */
  controller: AbortController;
  /** Resolves once the execution settled, however it ended. */
  settled: Promise<void>;
  /** Set by {@link JobManager.cancel}: the run moved on, the attempt only has to die. */
  cancelled: boolean;
};

/** What {@link createRunUpdates} returns. */
type RunUpdates = {
  /** Records the latest progress; flushed on the next tick. */
  progress(update: RunProgress): void;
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
  let progress: RunProgress | undefined;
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

/** The message of any thrown value, for a failed run's excerpt. */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** A copy without the `undefined`-valued keys — a cleared field leaves the snapshot. */
function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, field]) => field !== undefined)
  ) as T;
}

/** The command a group of jobs would run, or `undefined` when it can't be planned. */
function previewCommand(jobs: readonly Job[]): string | undefined {
  try {
    const args = buildRunArgs(planRun(jobs));
    return args.length > 0 ? formatCommand(args) : undefined;
  } catch {
    return undefined;
  }
}

/** Whether two planned snapshots would render the same (what a re-plan compares). */
function samePlannedRun(a: Run, b: Run): boolean {
  return (
    a.status === b.status &&
    a.command === b.command &&
    a.source.path === b.source.path &&
    a.jobIds.length === b.jobIds.length &&
    a.jobIds.every((id, index) => id === b.jobIds[index])
  );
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
      const { source, file, cues } = spec as JobSpecs['add-stream'];
      const { replacesStream } = spec as JobSpecs['add-stream'];
      if (replacesStream !== undefined)
        return JSON.stringify(['subtitle-edit', source.path, replacesStream]);
      return cues ? undefined : JSON.stringify(['add', source.path, file.path]);
    }
    case 'reorder-streams':
    case 'extract-stream':
      return undefined;
    default:
      return jobType satisfies never;
  }
}

/**
 * A restored `queued`/`running` job comes back `pending`, its run id
 * cleared for the re-plan (see {@link JobManagerOptions}).
 */
function restored(job: Job): Job {
  if (job.status !== 'queued' && job.status !== 'running') return job;
  return { ...job, status: 'pending', runId: '', result: undefined };
}

/**
 * Creates a {@link JobManager}.
 *
 * @param options - {@link JobManagerOptions}.
 * @returns The manager, with `options.initialJobs` loaded and planned.
 * @example
 * ```ts
 * const jobs = createJobManager({ binaries: () => resolver.currentFfmpeg() });
 * jobs.on('runChanged', (run) => sendToRenderer('jobs.runChanged', run));
 * const job = jobs.create('extract-stream', { source, stream });
 * jobs.run(job.runId);
 * ```
 */
export function createJobManager(options: JobManagerOptions): JobManager {
  const { binaries } = options;
  const newId = options.newId ?? randomUUID;
  const execute = options.execute ?? executeRun;
  const now = options.now ?? Date.now;
  const emitter = createEmitter<JobManagerEvents>();
  let jobs: readonly Job[] = [];
  const jobOrder = new Map<string, number>();
  // Only the currently open workspace can retain an editable saved revision.
  let savedRevision: readonly Job[] = [];
  let workspaceSession: AbortSignal | undefined;
  const dismissedCompletedJobs = new Set<string>();
  let runs: readonly Run[] = [];
  let editedOutputFormat = options.editedOutputFormat ?? 'source';

  /**
   * Run ids currently `queued`, oldest first — the actual order runs were
   * queued in, which needn't match creation order. {@link promote} and
   * {@link cancel} keep this in sync with the `queued` runs.
   */
  const queuedRunOrder: string[] = [];

  /** The CURRENT execution attempt of each executing run, by run id. */
  const currentAttempts = new Map<string, RunAttempt>();

  /** Every attempt with a process, superseded ones included — what the drain awaits. */
  const attempts = new Set<RunAttempt>();

  const findJob = (id: string): Job | undefined =>
    jobs.find((job) => job.id === id);
  const findRun = (id: string): Run | undefined =>
    runs.find((run) => run.id === id);
  const runMembers = (runId: string): readonly Job[] =>
    jobs.filter((job) => job.runId === runId);
  const hasRunning = (): boolean =>
    runs.some((run) => run.status === 'running');

  /** Replaces the jobs `matches` selects with their patched snapshots, emitting each. */
  function patchJobs(
    matches: (job: Job) => boolean,
    patch: JobPatch | ((job: Job) => JobPatch)
  ): void {
    const changed: Job[] = [];
    jobs = jobs.map((job) => {
      if (!matches(job)) return job;
      const fields = typeof patch === 'function' ? patch(job) : patch;
      const next = withoutUndefined({ ...job, ...fields }) as Job;
      changed.push(next);
      return next;
    });
    for (const job of changed) emitter.emit('changed', job);
  }

  /** Patches every job of a run (see {@link patchJobs}). */
  function patchRunJobs(
    runId: string,
    patch: JobPatch | ((job: Job) => JobPatch)
  ): void {
    patchJobs((job) => job.runId === runId, patch);
  }

  /** Replaces a run with its patched snapshot, emitting it. */
  function updateRun(id: string, patch: RunPatch): void {
    const run = findRun(id);
    if (!run) return;
    const next = withoutUndefined({ ...run, ...patch });
    runs = runs.map((entry) => (entry.id === id ? next : entry));
    emitter.emit('runChanged', next);
  }

  function removeRun(id: string): void {
    if (!findRun(id)) return;
    runs = runs.filter((run) => run.id !== id);
    emitter.emit('runRemoved', id);
  }

  function removeJob(id: string): void {
    const job = findJob(id);
    if (!job) return;
    if (job.status === 'done') dismissedCompletedJobs.add(id);
    jobs = jobs.filter((job) => job.id !== id);
    emitter.emit('removed', id);
  }

  /**
   * Re-plans the pending jobs: the compiler's groups become the `planned`
   * runs, each keeping the id of the previous planned run it overlaps most
   * (so a group only grows or shrinks in place — the card never
   * reshuffles), new groups get new ids, emptied planned runs leave. Every
   * pending job's run id is set to its group's. Runs are emitted only when
   * their snapshot differs; jobs when their run id changed — which is also
   * how a NEW job's first snapshot goes out, its run id set.
   */
  function replan(): void {
    // Remuxing always starts from the original source. A change to any
    // member needs the whole revision, while an extract is independent.
    const source = savedRevision[0]?.input.source.path;
    if (source !== undefined) {
      const editable = jobs.filter(
        (job) =>
          isEditableJob(job) &&
          isStructuralJob(job) &&
          job.input.source.path === source
      );
      const unchanged =
        editable.length === savedRevision.length &&
        editable.every((job, index) => {
          const saved = savedRevision[index];
          return (
            saved?.id === job.id && isDeepStrictEqual(saved.input, job.input)
          );
        });
      const status = unchanged ? 'saved' : 'pending';
      patchJobs((job) => editable.includes(job) && job.status !== status, {
        status,
        runId: '',
      });
    }
    const pending = jobs.filter((job) => job.status === 'pending');
    const adjustedPaths = new Map<string, string>();
    const groups = compileRuns(
      pending.map((job) => {
        if (!isStructuralJob(job)) return job;
        const outputPath = editedOutputPath(
          job.input.source,
          editedOutputFormat
        );
        if (outputPath === job.input.outputPath) return job;
        adjustedPaths.set(job.id, outputPath);
        return { ...job, input: { ...job.input, outputPath } } as Job;
      })
    );
    const planned = runs.filter((run) => run.status === 'planned');
    const claimed = new Set<string>();
    const nextById = new Map<string, Run>();
    const created: string[] = [];
    for (const group of groups) {
      const ids = new Set(group.jobs.map((job) => job.id));
      let best: Run | undefined;
      let bestOverlap = 0;
      for (const candidate of planned) {
        if (claimed.has(candidate.id)) continue;
        const overlap = candidate.jobIds.filter((id) => ids.has(id)).length;
        if (overlap > bestOverlap) {
          best = candidate;
          bestOverlap = overlap;
        }
      }
      const id = best?.id ?? newId();
      claimed.add(id);
      const command = previewCommand(group.jobs);
      nextById.set(id, {
        id,
        status: 'planned',
        source: group.source,
        jobIds: group.jobs.map((job) => job.id),
        ...(command === undefined ? {} : { command }),
      });
      if (!best) created.push(id);
    }

    const removed: string[] = [];
    const changed: Run[] = [];
    const rebuilt: Run[] = [];
    for (const run of runs) {
      if (run.status !== 'planned') {
        rebuilt.push(run);
        continue;
      }
      const next = nextById.get(run.id);
      if (!next) {
        removed.push(run.id);
        continue;
      }
      if (!samePlannedRun(run, next)) {
        changed.push(next);
      }
      rebuilt.push(next);
    }
    for (const id of created) {
      const run = nextById.get(id);
      if (!run) continue;
      rebuilt.push(run);
      changed.push(run);
    }
    runs = rebuilt;

    const runIdByJob = new Map<string, string>();
    for (const run of nextById.values()) {
      for (const jobId of run.jobIds) runIdByJob.set(jobId, run.id);
    }
    const changedJobs: Job[] = [];
    jobs = jobs.map((job) => {
      const runId = runIdByJob.get(job.id);
      const outputPath = adjustedPaths.get(job.id);
      if (
        runId === undefined ||
        (job.runId === runId && outputPath === undefined)
      )
        return job;
      const next =
        outputPath === undefined
          ? { ...job, runId }
          : ({ ...job, runId, input: { ...job.input, outputPath } } as Job);
      changedJobs.push(next);
      return next;
    });

    for (const run of changed) emitter.emit('runChanged', run);
    for (const id of removed) emitter.emit('runRemoved', id);
    for (const job of changedJobs) emitter.emit('changed', job);
  }

  /** Whether an attempt may still touch its run: current, and not cancelled. */
  function isLive(attempt: RunAttempt): boolean {
    return currentAttempts.get(attempt.runId) === attempt && !attempt.cancelled;
  }

  /** Patches the run of a live attempt (see {@link RunAttempt}). */
  function patchAttemptRun(attempt: RunAttempt, patch: RunPatch): void {
    if (!isLive(attempt)) return;
    updateRun(attempt.runId, patch);
  }

  /**
   * Keep workspace IDs stable for track placements, selections and undo.
   * Give the finished run independent snapshots so dismissing it is harmless.
   */
  function retainEdits(runId: string): void {
    const members = runMembers(runId);
    savedRevision = members.filter(isStructuralJob);
    const ids = new Map(savedRevision.map((job) => [job.id, newId()]));
    const snapshots: Job[] = [];
    jobs = jobs.map((job) => {
      const id = ids.get(job.id);
      if (!id) return job;
      const snapshot = { ...job, id };
      if (
        snapshot.type === 'reorder-streams' &&
        snapshot.input.addedStreamPlacements
      ) {
        snapshot.input = {
          ...snapshot.input,
          addedStreamPlacements: snapshot.input.addedStreamPlacements.map(
            (placement) => ({
              ...placement,
              jobId: ids.get(placement.jobId) ?? placement.jobId,
            })
          ),
        };
      }
      snapshots.push(snapshot);
      jobOrder.set(id, jobOrder.size);
      return { ...job, status: 'pending', runId: '' };
    });
    jobs = [...jobs, ...snapshots];
    updateRun(runId, {
      jobIds: members.map((job) => ids.get(job.id) ?? job.id),
    });
    replan();
  }

  /** Ends a live attempt's run: its final patch plus the elapsed time, then the next queued run. */
  function finishRun(
    attempt: RunAttempt,
    startedAt: number,
    status: RunStatus,
    patch: RunPatch,
    jobPatch: (job: Job) => JobPatch
  ): void {
    if (!isLive(attempt)) return;
    const elapsed: Seconds = (now() - startedAt) / 1000;
    if (patch.error) {
      log.error(
        `Run ${attempt.runId} failed after ${formatJobDuration(elapsed)} (${patch.error.kind}): ${patch.error.excerpt}`
      );
    } else {
      log.info(
        `Run ${attempt.runId} finished in ${formatJobDuration(elapsed)}`
      );
    }
    updateRun(attempt.runId, { ...patch, status, elapsed });
    patchRunJobs(attempt.runId, jobPatch);
    promote();
  }

  /**
   * Executes one attempt: resolves the binary, plans the command, spawns
   * it, keeps progress and log on the run, finishes the run and its jobs.
   * Every outcome is handled here — a cancellation leaves the snapshots as
   * {@link JobManager.cancel} put them.
   */
  async function executeAttempt(attempt: RunAttempt): Promise<void> {
    const { runId, controller } = attempt;
    const edited = runMembers(runId).find(isStructuralJob);
    const session =
      edited && options.workspaceSignal?.(edited.input.source.path);
    if (session && !session.aborted && workspaceSession !== session) {
      workspaceSession = session;
      session.addEventListener(
        'abort',
        () => {
          if (workspaceSession !== session) return;
          savedRevision = [];
          workspaceSession = undefined;
          patchJobs((job) => job.workspaceFailure === true, {
            workspaceFailure: undefined,
          });
        },
        { once: true }
      );
    }
    const startedAt = now();
    patchAttemptRun(attempt, { startedAt });
    const fail = (error: RunError): void => {
      finishRun(attempt, startedAt, 'failed', { error }, (job) => ({
        status: 'failed',
        workspaceFailure:
          session && !session.aborted && isStructuralJob(job)
            ? true
            : undefined,
      }));
    };

    const paths = await binaries();
    if (!isLive(attempt)) return;
    if (!paths) {
      fail({ kind: 'binary-missing', excerpt: NO_FFMPEG_EXCERPT });
      return;
    }

    let plan: RunPlan;
    let args: string[];
    try {
      plan = planRun(runMembers(runId), options.subtitleBytes);
      args = buildRunArgs(plan);
    } catch (error) {
      fail({ kind: 'exit', excerpt: errorMessage(error) });
      return;
    }
    if (args.length > 0) {
      const command = formatCommand(args);
      patchAttemptRun(attempt, { command });
      log.debug(`Run ${runId} starting (${paths.ffmpeg}): ${command}`);
    }

    const updates = createRunUpdates((patch) =>
      patchAttemptRun(attempt, patch)
    );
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
    if (!isLive(attempt)) return;
    const mode =
      session && !session.aborted ? options.afterSave?.() : undefined;
    if (mode === 'keep') retainEdits(runId);
    else if (session && !session.aborted) savedRevision = [];
    const sizes = new Map(
      result.value.outputs.map((output) => [output.outputPath, output.size])
    );
    finishRun(attempt, startedAt, 'done', {}, (job) => {
      const size = sizes.get(job.input.outputPath);
      return {
        status: 'done',
        result: {
          outputPath: job.input.outputPath,
          ...(size === undefined ? {} : { size }),
        },
      };
    });
    if (mode === 'open' && edited) {
      options.openOutput?.(edited.input.source.path, edited.input.outputPath);
    }
  }

  /** Registers and starts an attempt for the run that just became `running`. */
  function startRun(runId: string): void {
    const attempt: RunAttempt = {
      runId,
      controller: new AbortController(),
      settled: Promise.resolve(),
      cancelled: false,
    };
    currentAttempts.set(runId, attempt);
    attempts.add(attempt);
    attempt.settled = executeAttempt(attempt)
      .catch((error: unknown) => {
        log.error(`Run ${runId} crashed:`, error);
      })
      .finally(() => {
        attempts.delete(attempt);
        if (currentAttempts.get(runId) === attempt) {
          currentAttempts.delete(runId);
        }
      });
  }

  /** Moves a planned run and its jobs to `running` or `queued`, starting it when running. */
  function admit(runId: string): void {
    const run = findRun(runId);
    if (!run || run.status !== 'planned') return;
    const queued = hasRunning();
    if (queued) {
      queuedRunOrder.push(runId);
      log.debug(`Run ${runId} queued: another run is executing`);
    }
    const status = queued ? 'queued' : 'running';
    updateRun(runId, { status });
    patchRunJobs(runId, { status, result: undefined });
    if (!queued) startRun(runId);
  }

  /** Starts the oldest queued run (by actual queuing order) while the (single) slot is free. */
  function promote(): void {
    if (hasRunning()) return;
    const runId = queuedRunOrder.shift();
    if (runId === undefined) return;
    updateRun(runId, { status: 'running' });
    patchRunJobs(runId, { status: 'running' });
    startRun(runId);
  }

  // Load the initial jobs: finished ones keep their runs (by run id, an
  // orphan getting one of its own), the rest are planned afresh.
  {
    const initial = (options.initialJobs ?? []).map(restored);
    jobs = initial;
    const finished = new Map<string, Run>();
    for (const job of initial) {
      jobOrder.set(job.id, jobOrder.size);
      if (job.status !== 'done' && job.status !== 'failed') continue;
      const runId = job.runId === '' ? newId() : job.runId;
      const run = finished.get(runId);
      if (run) {
        finished.set(runId, { ...run, jobIds: [...run.jobIds, job.id] });
        continue;
      }
      finished.set(runId, {
        id: runId,
        status: job.status,
        source: job.input.source,
        jobIds: [job.id],
      });
    }
    runs = [...finished.values()];
    jobs = jobs.map((job) =>
      job.status === 'done' || job.status === 'failed'
        ? {
            ...job,
            runId:
              job.runId === ''
                ? ([...finished.values()].find((run) =>
                    run.jobIds.includes(job.id)
                  )?.id ?? '')
                : job.runId,
          }
        : job
    );
    replan();
  }

  const manager: JobManager = {
    list: () => jobs,

    runs: () => runs,

    setEditedOutputFormat(format) {
      if (format === editedOutputFormat) return;
      editedOutputFormat = format;
      replan();
    },

    create(type, spec) {
      if (type === 'reorder-streams') {
        const previous = jobs.findLast(
          (job) =>
            job.type === 'reorder-streams' &&
            isWorkspaceJob(job) &&
            job.input.source.path === spec.source.path
        );
        if (previous) {
          if (!isEditableJob(previous)) {
            throw new Error('The stream reorder is already queued or running');
          }
          const updated = {
            ...previous,
            input: { ...spec, outputPath: previous.input.outputPath },
          } as JobOf<typeof type>;
          jobs = jobs.map((job) =>
            job.id === previous.id ? (updated as Job) : job
          );
          replan();
          const current = findJob(previous.id);
          if (current === updated) emitter.emit('changed', updated as Job);
          return (current ?? updated) as JobOf<typeof type>;
        }
      }
      const key = stagingKey(type, spec);
      const existing =
        key === undefined
          ? undefined
          : jobs.find(
              (job) =>
                isWorkspaceJob(job) && stagingKey(job.type, job.input) === key
            );
      if (existing) {
        if (type === 'add-stream') {
          const { editedCues } = spec as JobSpecs['add-stream'];
          if (editedCues !== undefined) {
            manager.updateSubtitleCues(existing.id, editedCues);
            return (findJob(existing.id) ?? existing) as JobOf<typeof type>;
          }
        }
        return existing as JobOf<typeof type>;
      }
      const defaultPath = defaultOutputPath(type, spec, editedOutputFormat);
      let outputPath = defaultPath;
      if (type === 'extract-stream') {
        const reserved = new Set(
          jobs
            .filter((job) => ACTIVE_JOB_STATUSES.includes(job.status))
            .map((job) => job.input.outputPath)
        );
        for (let suffix = 2; reserved.has(outputPath); suffix += 1) {
          outputPath = numberedOutputPath(defaultPath, suffix);
        }
      }
      const input = {
        ...spec,
        outputPath,
      } as JobInputs[typeof type];
      const job: JobOf<typeof type> = {
        id: newId(),
        type,
        status: 'pending',
        input,
        runId: '',
      };
      jobOrder.set(job.id, jobOrder.size);
      jobs = [...jobs, job as Job];
      log.debug(
        `Staged ${type} job ${job.id}: ${spec.source.path} → ${input.outputPath}`
      );
      replan();
      return (findJob(job.id) ?? job) as JobOf<typeof type>;
    },

    updateSubtitleCues(jobId, cues) {
      const job = findJob(jobId);
      if (
        job?.type !== 'add-stream' ||
        !isEditableJob(job) ||
        addedStreamType(job.input.file.path) !== 'subtitle'
      ) {
        throw new Error('Only pending subtitle additions can be edited');
      }
      const updated = { ...job, input: { ...job.input, editedCues: cues } };
      jobs = jobs.map((entry) => (entry.id === jobId ? updated : entry));
      replan();
      const current = findJob(jobId);
      if (current === updated) {
        emitter.emit('changed', updated);
      }
    },

    run(runId) {
      const run = findRun(runId);
      if (!run) return;
      if (run.status === 'planned') {
        admit(runId);
        return;
      }
      if (run.status !== 'failed') return;
      log.debug(`Retrying run ${runId}`);
      const memberIds = run.jobIds;
      updateRun(runId, {
        status: 'planned',
        command: undefined,
        progress: undefined,
        error: undefined,
        log: undefined,
        elapsed: undefined,
      });
      patchRunJobs(runId, {
        status: 'pending',
        result: undefined,
        workspaceFailure: undefined,
      });
      replan();
      const targets = new Set<string>();
      for (const id of memberIds) {
        const target = findJob(id)?.runId;
        if (target !== undefined) targets.add(target);
      }
      for (const target of targets) admit(target);
    },

    runOnly(jobId) {
      const job = findJob(jobId);
      if (!job || job.status !== 'pending') return;
      const run = findRun(job.runId);
      if (!run || run.status !== 'planned') return;
      const members = runMembers(run.id);
      const group = runOnlyGroup(job, members);
      if (group.length === members.length) {
        admit(run.id);
        return;
      }
      const id = newId();
      log.debug(
        `Job ${jobId} runs alone: ${group.length} job(s) split from run ${run.id} into run ${id}`
      );
      const groupIds = new Set(group.map((member) => member.id));
      const queued = hasRunning();
      if (queued) queuedRunOrder.push(id);
      const status = queued ? 'queued' : 'running';
      const command = previewCommand(group);
      const split: Run = {
        id,
        status,
        source: run.source,
        jobIds: group.map((member) => member.id),
        ...(command === undefined ? {} : { command }),
      };
      runs = [...runs, split];
      emitter.emit('runChanged', split);
      patchJobs((candidate) => groupIds.has(candidate.id), {
        runId: id,
        status,
        result: undefined,
      });
      if (!queued) startRun(id);
      replan();
    },

    runAll() {
      const plannedIds = runs
        .filter((run) => run.status === 'planned')
        .map((run) => run.id);
      for (const id of plannedIds) admit(id);
    },

    cancel(runId) {
      const run = findRun(runId);
      if (!run || (run.status !== 'queued' && run.status !== 'running')) {
        return;
      }
      const index = queuedRunOrder.indexOf(runId);
      if (index !== -1) queuedRunOrder.splice(index, 1);
      const attempt = currentAttempts.get(runId);
      if (attempt) {
        attempt.cancelled = true;
        attempt.controller.abort();
        currentAttempts.delete(runId);
      }
      log.info(`Run ${runId} cancelled (it was ${run.status})`);
      updateRun(runId, {
        status: 'planned',
        command: undefined,
        progress: undefined,
        log: undefined,
      });
      patchRunJobs(runId, { status: 'pending', result: undefined });
      promote();
      replan();
    },

    discard(jobId) {
      const job = findJob(jobId);
      if (!job) return;
      const run = findRun(job.runId);
      if (run && (run.status === 'queued' || run.status === 'running')) {
        manager.cancel(run.id);
      }
      const runId = findJob(jobId)?.runId ?? job.runId;
      removeJob(jobId);
      log.debug(`Discarded ${job.type} job ${jobId}`);
      const owner = findRun(runId);
      if (owner) {
        const remaining = runMembers(runId);
        if (remaining.length === 0) {
          removeRun(runId);
        } else if (owner.status !== 'planned') {
          updateRun(runId, { jobIds: remaining.map((member) => member.id) });
        }
      }
      replan();
    },

    restorePending(changes) {
      for (const { id, before } of changes) {
        if (!jobOrder.has(id) || dismissedCompletedJobs.has(id)) return false;
        const current = findJob(id);
        const expected = before;
        if (!current && !expected) continue;
        if (
          !current ||
          !expected ||
          !isEditableJob(current) ||
          current.type !== expected.type
        )
          return false;
        const input = isStructuralJob(current)
          ? { ...current.input, outputPath: expected.input.outputPath }
          : current.input;
        if (!isDeepStrictEqual(input, expected.input)) return false;
      }
      const ids = new Set(changes.map(({ id }) => id));
      const previous = new Map(jobs.map((job) => [job.id, job]));
      const restored = changes.flatMap(({ after }) => (after ? [after] : []));
      const next = jobs.filter(({ id }) => !ids.has(id));
      const reserved = new Set(
        next
          .filter(
            (job) =>
              job.type === 'extract-stream' &&
              ACTIVE_JOB_STATUSES.includes(job.status)
          )
          .map((job) => job.input.outputPath)
      );
      for (const job of restored) {
        const defaultPath = defaultOutputPath(
          job.type,
          job.input,
          editedOutputFormat
        );
        const outputPath = isStructuralJob(job)
          ? defaultPath
          : job.input.outputPath;
        if (!isStructuralJob(job)) {
          // Restored extraction names follow the same default and suffix as create().
          const stem = fileStem(defaultPath);
          const suffix = Number(fileStem(outputPath).slice(stem.length + 1));
          if (
            outputPath !== defaultPath &&
            (!Number.isSafeInteger(suffix) ||
              suffix < 2 ||
              outputPath !== numberedOutputPath(defaultPath, suffix))
          )
            return false;
          if (reserved.has(outputPath)) return false;
          reserved.add(outputPath);
        }
        next.push({
          id: job.id,
          type: job.type,
          input: { ...job.input, outputPath },
          status: 'pending',
          runId: previous.get(job.id)?.runId ?? '',
        } as Job);
      }
      // Creation order is stable even when unrelated finished jobs were dismissed.
      jobs = next.sort((a, b) => jobOrder.get(a.id)! - jobOrder.get(b.id)!);
      for (const { id, after } of changes) {
        if (!after) emitter.emit('removed', id);
      }
      replan();
      for (const job of restored) {
        const current = findJob(job.id);
        if (current) emitter.emit('changed', current);
      }
      return true;
    },

    discardPlanned(runId) {
      const planned = runs.filter(
        (run) =>
          run.status === 'planned' && (runId === undefined || run.id === runId)
      );
      if (planned.length === 0) return;
      for (const run of planned) {
        for (const jobId of run.jobIds) removeJob(jobId);
        log.debug(
          `Discarded planned run ${run.id} with ${run.jobIds.length} job(s)`
        );
      }
      replan();
    },

    dismiss(runId) {
      const run = findRun(runId);
      if (!run || (run.status !== 'done' && run.status !== 'failed')) return;
      for (const jobId of run.jobIds) removeJob(jobId);
      removeRun(runId);
      log.debug(
        `Dismissed ${run.status} run ${runId} with ${run.jobIds.length} job(s)`
      );
    },

    dismissDone() {
      const doneIds = runs
        .filter((run) => run.status === 'done')
        .map((run) => run.id);
      for (const id of doneIds) manager.dismiss(id);
    },

    hasActiveRuns: () => attempts.size > 0,

    async drain() {
      const live = [...attempts];
      for (const attempt of live) {
        attempt.cancelled = true;
        attempt.controller.abort();
      }
      await Promise.allSettled(live.map((attempt) => attempt.settled));
    },

    on: (name, listener) => emitter.on(name, listener),
  };

  return manager;
}
