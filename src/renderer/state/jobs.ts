import { atom, getDefaultStore, useAtomValue } from 'jotai';
import { atomFamily } from 'jotai-family';
import { selectAtom } from 'jotai/utils';
import { useMemo } from 'react';

import * as api from '@renderer/api';
import { ACTIVE_JOB_STATUSES } from '@shared/jobs';
import type { Job, JobOf, JobSpecs, JobType, Run } from '@shared/jobs';
import type { SubtitleCue } from '@shared/media';

import { log } from './logs';
import { startJobsSync } from './private/jobs-sync';

/**
 * Jobs state: the renderer's MIRROR of the main process's jobs and runs —
 * main OWNS both (`src/main/jobs`, roadmap 5.3/5.12). `jobsAtom` and
 * `runsAtom` are the source of truth INSIDE the renderer, because React
 * renders from memory, and they are written only by the mirror
 * (`private/jobs-sync.ts`: every `jobs.*` push event, plus the one-time
 * hydration in {@link loadJobs}). The actions below are one-line requests to
 * main; the resulting change comes back as an event, never as a local
 * write.
 *
 * The Jobs screen renders RUNS (one card each, newest first) with their
 * jobs as rows. PENDING (and queued/running) structural jobs double as the
 * workspace's staged stream changes — the streams panel derives its staged
 * add/removal marks from the job list, so there is no separate "staged
 * changes" store to keep in sync (see "State management" in AGENTS.md).
 */

/**
 * The job list, newest first. State-layer internal: components go through
 * the hooks below, other state domains may derive from it. Written ONLY by
 * the mirror — see the module doc.
 */
export const jobsAtom = atom<readonly Job[]>([]);

/** The run list, newest first. Written ONLY by the mirror — see the module doc. */
export const runsAtom = atom<readonly Run[]>([]);

/** Whether two id lists hold the same ids in the same order. */
const sameIds = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((id, index) => id === b[index]);

/** Run ids in list order; only notifies when ids actually change. */
const runIdsAtom = selectAtom(
  runsAtom,
  (runs) => runs.map((run) => run.id),
  sameIds
);

/**
 * One derived atom per run id. A `jobs.runChanged` event replaces the list
 * array, but unchanged runs keep their reference — so only the affected
 * run's subscribers re-render (why jotai was chosen, see AGENTS.md).
 */
const runFamily = atomFamily((id: string) =>
  atom((get) => get(runsAtom).find((run) => run.id === id))
);

/** One derived atom per job id (see {@link runFamily}). */
const jobFamily = atomFamily((id: string) =>
  atom((get) => get(jobsAtom).find((job) => job.id === id))
);

/** Count of active (pending/queued/running) jobs — the nav-rail badge. */
const badgeCountAtom = atom(
  (get) =>
    get(jobsAtom).filter((job) => ACTIVE_JOB_STATUSES.includes(job.status))
      .length
);

/** Count of jobs waiting to run (pending + queued). */
const pendingCountAtom = atom(
  (get) =>
    get(jobsAtom).filter(
      (job) => job.status === 'pending' || job.status === 'queued'
    ).length
);

/** Count of running jobs. */
const runningCountAtom = atom(
  (get) => get(jobsAtom).filter((job) => job.status === 'running').length
);

/** Progress of the single active run. Log updates do not change this value. */
const runningPercentAtom = atom(
  (get) =>
    get(runsAtom).find((run) => run.status === 'running')?.progress?.percent
);

/**
 * Whether any run is `planned` — i.e. "Run all" would actually start
 * something. Narrower than {@link JobsSummary}'s `pendingCount`, which also
 * counts `queued` jobs (already admitted, only waiting for the slot).
 */
const hasPlannedRunsAtom = atom((get) =>
  get(runsAtom).some((run) => run.status === 'planned')
);

const hasMultiplePlannedRunsAtom = atom(
  (get) => get(runsAtom).filter((run) => run.status === 'planned').length > 1
);

/**
 * Whether any run is successfully finished (`done`) — gates "Clear
 * finished", which deliberately leaves failed runs alone (see
 * {@link dismissDoneRuns}).
 */
const hasDoneRunsAtom = atom((get) =>
  get(runsAtom).some((run) => run.status === 'done')
);

const store = getDefaultStore();

/**
 * Starts mirroring main's jobs and runs: subscribes to the push events
 * FIRST, then hydrates from `jobs.list()` and `jobs.runs()` — an event
 * that raced the lists simply overwrites the same id, since events carry
 * full snapshots. Hydration only ADDS entries the mirror doesn't already
 * know about (from an event that landed before the lists resolved) and
 * never resurrects one a removal event already dropped in that same
 * window, so the list responses can't clobber a newer event no matter
 * which settles first. `main.tsx` awaits it before the first render, next
 * to `loadSettings()`. The nav-rail badge and the status bar need the
 * lists whether or not the Jobs screen is mounted, which is why the
 * subscription is app-level rather than an `onMount` one. Main lists
 * oldest first; the UI shows newest first.
 */
export async function loadJobs(): Promise<void> {
  const removedJobs = new Set<string>();
  const removedRuns = new Set<string>();
  startJobsSync(
    jobsAtom,
    runsAtom,
    (id) => {
      removedJobs.add(id);
      jobFamily.remove(id);
    },
    (id) => {
      removedRuns.add(id);
      runFamily.remove(id);
    }
  );
  const [jobs, runs] = await Promise.all([api.listJobs(), api.listRuns()]);
  const hydrate = <T extends { id: string }>(
    current: readonly T[],
    fetched: readonly T[],
    removed: ReadonlySet<string>
  ): readonly T[] => {
    const knownIds = new Set(current.map((entry) => entry.id));
    const added = [...fetched]
      .reverse()
      .filter((entry) => !knownIds.has(entry.id) && !removed.has(entry.id));
    return [...current, ...added];
  };
  store.set(jobsAtom, (current) => hydrate(current, jobs, removedJobs));
  store.set(runsAtom, (current) => hydrate(current, runs, removedRuns));
}

/**
 * Stages a job: asks main to create it `pending` (main derives its output
 * path and plans its run). Used by the workspace/subtitle-editing staging
 * actions; the new row and its run arrive through the mirror.
 *
 * @typeParam T - The job type.
 * @param type - The job type.
 * @param spec - What the job operates on.
 * @returns The created job, as main returned it.
 */
export function stageJob<T extends JobType>(
  type: T,
  spec: JobSpecs[T]
): Promise<JobOf<T>> {
  return api.createJob(type, spec);
}

/** Saves an edited snapshot on the existing staged subtitle job. */
export function saveStagedSubtitleCues(
  jobId: string,
  cues: readonly SubtitleCue[] | undefined
): Promise<void> {
  return api.updateSubtitleCues(jobId, cues);
}

/**
 * Watches a fire-and-forget request to main: its OUTCOME arrives as
 * `jobs.*` events, so only a failure of the request itself (a rejected
 * argument, an IPC error) needs handling — logged, naming what the user
 * tried.
 *
 * @param action - What was requested, completing "Could not …".
 * @param request - The pending request.
 */
function sendJobRequest(action: string, request: Promise<void>): void {
  request.catch((error: unknown) => {
    log.error(`Could not ${action}:`, error);
  });
}

/**
 * Serializes cue staging by source and track. Run admission waits for these
 * writes so it freezes the latest workspace revision.
 */
const pendingCueWrites = new Map<string, Promise<void>>();

export function queueCueWrite(key: string, update: () => Promise<void>): void {
  const previous = pendingCueWrites.get(key) ?? Promise.resolve();
  const write = previous
    .then(async () => {
      if (pendingCueWrites.get(key) === write) await update();
    })
    .catch((error: unknown) => {
      log.error('Could not stage subtitle edits:', error);
    })
    .finally(() => {
      if (pendingCueWrites.get(key) === write) pendingCueWrites.delete(key);
    });
  pendingCueWrites.set(key, write);
}

async function flushCueWrites(): Promise<void> {
  while (pendingCueWrites.size > 0)
    await Promise.all(pendingCueWrites.values());
}

/**
 * Runs a planned run now — every job in it — `running`, or `queued` while
 * another run is in progress (the queue is serial today). On a failed run
 * this is Retry: main re-plans its jobs and admits them.
 *
 * @param runId - The run to start.
 */
export function runNow(runId: string): void {
  sendJobRequest(
    `start run ${runId}`,
    flushCueWrites().then(() => api.startRun(runId))
  );
}

/**
 * Runs a pending job's own group alone ("Run only this"): main splits the
 * jobs sharing its output into a run of their own and starts it; the rest
 * of the planned run stays planned.
 *
 * @param jobId - The job to run alone.
 */
export function runOnly(jobId: string): void {
  sendJobRequest(
    `run job ${jobId} alone`,
    flushCueWrites().then(() => api.runJobAlone(jobId))
  );
}

/**
 * Cancels a queued/running run: its jobs return to pending (re-planned),
 * and the oldest queued run is promoted.
 *
 * @param runId - The run to cancel.
 */
export function cancelRun(runId: string): void {
  sendJobRequest(`cancel run ${runId}`, api.cancelRun(runId));
}

/**
 * Retries a failed run — an alias for {@link runNow}: main runs the same
 * `run` request either way.
 */
export const retryRun = runNow;

/**
 * Removes a job from the list. Discarding a pending add/remove job is how a
 * staged stream change is un-staged — the workspace's derived marks vanish
 * with it; main cancels its run first when it is executing.
 *
 * @param jobId - The job to discard.
 */
export function discardJob(jobId: string): void {
  sendJobRequest(`discard job ${jobId}`, api.discardJob(jobId));
}

/** Discards a planned run's jobs, or all planned jobs when called without an ID. */
function discardPlannedRuns(runId?: string): void {
  sendJobRequest(
    runId === undefined
      ? 'discard all planned runs'
      : `discard planned run ${runId}`,
    api.discardPlannedRuns(runId)
  );
}

/**
 * Removes a finished (done/failed) run with its jobs — the card's Dismiss,
 * plain housekeeping: nothing is undone, outputs stay on disk.
 *
 * @param runId - The run to dismiss.
 */
export function dismissRun(runId: string): void {
  sendJobRequest(`dismiss run ${runId}`, api.dismissRun(runId));
}

/** Runs every planned run, oldest first (main's serial queue admits one at a time). */
export function runAllJobs(): void {
  sendJobRequest(
    'run all the planned runs',
    flushCueWrites().then(() => api.runAllJobs())
  );
}

/**
 * Removes every successfully finished (`done`) run at once — the Jobs
 * screen's "Clear finished". Failed runs deliberately stay: a failure still
 * needs a decision (Retry, or an explicit Dismiss). Like Dismiss, nothing
 * is undone — outputs stay on disk.
 */
export function dismissDoneRuns(): void {
  sendJobRequest('clear the finished runs', api.dismissDoneRuns());
}

/** The job actions, as one stable object for {@link useJobActions}. */
const JOB_ACTIONS = {
  runNow,
  runOnly,
  cancelRun,
  retryRun,
  discardJob,
  discardPlannedRuns,
  dismissRun,
  runAllJobs,
  dismissDoneRuns,
} as const;

/**
 * The run ids in list order (newest first). Subscribes to id changes only —
 * a run's own changes don't re-render the list, just the affected card via
 * {@link useRun}.
 *
 * @returns The current run ids.
 */
export function useRunIds(): readonly string[] {
  return useAtomValue(runIdsAtom);
}

/**
 * One run by id — re-renders only when THAT run changes.
 *
 * @param id - The run id (from {@link useRunIds}).
 * @returns The run, or `undefined` after it is removed.
 */
export function useRun(id: string): Run | undefined {
  return useAtomValue(runFamily(id));
}

/**
 * One job by id — re-renders only when THAT job changes.
 *
 * @param id - The job id.
 * @returns The job, or `undefined` after it is discarded.
 */
export function useJob(id: string): Job | undefined {
  return useAtomValue(jobFamily(id));
}

/**
 * The jobs of a run, in the run's order — the rows of its card. Jobs the
 * mirror doesn't hold (yet) are skipped.
 *
 * @param jobIds - The run's job ids.
 * @returns The jobs found.
 */
export function useRunJobs(jobIds: readonly string[]): readonly Job[] {
  const jobs = useAtomValue(jobsAtom);
  return useMemo(
    () =>
      jobIds
        .map((id) => jobs.find((job) => job.id === id))
        .filter((job): job is Job => job !== undefined),
    [jobs, jobIds]
  );
}

/** What {@link useJobsSummary} returns. */
export type JobsSummary = {
  /** Jobs waiting to run (pending + queued). */
  pendingCount: number;
  /** Jobs currently running. */
  runningCount: number;
  /** Measured percent of the currently running jobs. */
  runningPercent?: number;
};

/** Active (pending, queued, and running) jobs for the nav-rail badge. */
export function useJobsBadgeCount(): number {
  return useAtomValue(badgeCountAtom);
}

/**
 * Aggregate job counts for the app shell (nav-rail badge, status bar). The
 * status bar formats its own text from these — state never exports
 * preformatted strings.
 *
 * @returns The current {@link JobsSummary}.
 */
export function useJobsSummary(): JobsSummary {
  return {
    pendingCount: useAtomValue(pendingCountAtom),
    runningCount: useAtomValue(runningCountAtom),
    runningPercent: useAtomValue(runningPercentAtom),
  };
}

/**
 * Whether any run is planned — gates the Jobs screen's "Run all" button
 * (queued runs don't count: they are already set to run).
 *
 * @returns `true` while at least one run is `planned`.
 */
export function useHasPlannedRuns(): boolean {
  return useAtomValue(hasPlannedRunsAtom);
}

/** Whether the Jobs header can discard more than one planned run. */
export function useHasMultiplePlannedRuns(): boolean {
  return useAtomValue(hasMultiplePlannedRunsAtom);
}

/**
 * Whether any run is successfully finished — gates the Jobs screen's
 * "Clear finished" button, which only sweeps `done` runs (failed ones stay
 * until retried or dismissed individually).
 *
 * @returns `true` while at least one run is `done`.
 */
export function useHasDoneRuns(): boolean {
  return useAtomValue(hasDoneRunsAtom);
}

/** What {@link useJobActions} returns. */
export type JobActions = typeof JOB_ACTIONS;

/**
 * The job and run actions for components (the cards' Run now/Cancel/
 * Retry/Dismiss, the rows' Run only this/Discard, "Run all", "Clear
 * finished"). A stable object — safe to destructure in render.
 *
 * @returns The {@link JobActions}.
 */
export function useJobActions(): JobActions {
  return JOB_ACTIONS;
}
