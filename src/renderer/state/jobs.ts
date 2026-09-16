import { atom, getDefaultStore, useAtomValue } from 'jotai';
import { atomFamily } from 'jotai-family';
import { selectAtom } from 'jotai/utils';

import * as api from '@renderer/api';
import { ACTIVE_JOB_STATUSES } from '@shared/jobs';
import type { Job, JobOf, JobSpecs, JobType } from '@shared/jobs';

import { startJobsSync } from './private/jobs-sync';

/**
 * Jobs state: the renderer's MIRROR of the main process's job list — main
 * OWNS the jobs (`src/main/jobs`, roadmap 5.3). `jobsAtom` is the source of
 * truth INSIDE the renderer, because React renders from memory, and it is
 * written only by the mirror (`private/jobs-sync.ts`: every
 * `jobs.changed`/`jobs.removed` push event, plus the one-time hydration in
 * {@link loadJobs}). The actions below are one-line requests to main; the
 * resulting change comes back as an event, never as a local write.
 *
 * PENDING (and queued/running) structural jobs double as the workspace's
 * staged stream changes — the streams panel derives its staged add/removal
 * marks from this list, so there is no separate "staged changes" store to
 * keep in sync (see "State management" in AGENTS.md).
 */

/**
 * The job list, newest first. State-layer internal: components go through
 * the hooks below, other state domains may derive from it. Written ONLY by
 * the mirror — see the module doc.
 */
export const jobsAtom = atom<readonly Job[]>([]);

/** Job ids in list order; only notifies when ids actually change. */
const jobIdsAtom = selectAtom(
  jobsAtom,
  (jobs) => jobs.map((job) => job.id),
  (a, b) => a.length === b.length && a.every((id, index) => id === b[index])
);

/**
 * One derived atom per job id. A `jobs.changed` event replaces the list
 * array, but unchanged jobs keep their reference — so only the affected
 * job's subscribers re-render (why jotai was chosen, see AGENTS.md).
 */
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

/** The newest running job, if any — for the status bar's progress ticker. */
const runningJobAtom = atom((get) =>
  get(jobsAtom).find((job) => job.status === 'running')
);

/**
 * Whether any job is strictly `pending` — i.e. "Run all" would actually start
 * something. Narrower than {@link JobsSummary}'s `pendingCount`, which also
 * counts `queued` jobs (already admitted, only waiting for a free slot).
 */
const hasPendingJobsAtom = atom((get) =>
  get(jobsAtom).some((job) => job.status === 'pending')
);

/**
 * Whether any job is successfully finished (`done`) — gates "Clear finished",
 * which deliberately leaves failed jobs alone (see {@link dismissDoneJobs}).
 */
const hasDoneJobsAtom = atom((get) =>
  get(jobsAtom).some((job) => job.status === 'done')
);

const store = getDefaultStore();

/**
 * Starts mirroring main's job list: subscribes to the push events FIRST,
 * then hydrates from `jobs.list()` — an event that raced the list simply
 * overwrites the same id, since events carry full snapshots. Hydration only
 * ADDS jobs the mirror doesn't already know about (from an event that landed
 * before `list()` resolved) and never resurrects one a `jobs.removed` event
 * already dropped in that same window, so the list-response can't clobber a
 * newer event no matter which settles first. `main.tsx` awaits it before the
 * first render, next to `loadSettings()`. The nav-rail badge and the status
 * bar need the list whether or not the Jobs screen is mounted, which is why
 * the subscription is app-level rather than an `onMount` one. Main lists
 * oldest first (queue order); the UI shows newest first.
 */
export async function loadJobs(): Promise<void> {
  const removedSinceSubscribe = new Set<string>();
  startJobsSync(jobsAtom, (id) => {
    removedSinceSubscribe.add(id);
    jobFamily.remove(id);
  });
  const jobs = await api.listJobs();
  store.set(jobsAtom, (current) => {
    const knownIds = new Set(current.map((job) => job.id));
    const hydrated = [...jobs]
      .reverse()
      .filter(
        (job) => !knownIds.has(job.id) && !removedSinceSubscribe.has(job.id)
      );
    return [...current, ...hydrated];
  });
}

/**
 * Stages a job: asks main to create it `pending` (main derives its output
 * path). Used by the workspace/subtitle-editing staging actions; the new
 * card arrives through the mirror.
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

/**
 * Runs a pending/failed job: `running`, or `queued` while another run is in
 * progress (the queue is serial today) — together with its run group (see
 * "jobs versus runs", AGENTS.md roadmap 5.4).
 *
 * @param id - The job to run.
 */
export function runJob(id: string): void {
  void api.runJob(id);
}

/**
 * Cancels a queued/running job's WHOLE run back to `pending`; the oldest
 * queued run is promoted.
 *
 * @param id - The job to cancel.
 */
export function cancelJob(id: string): void {
  void api.cancelJob(id);
}

/**
 * Retries a failed job — an alias for {@link runJob}: main runs the same
 * `run` request either way, recompiling the job's run group.
 */
export const retryJob = runJob;

/**
 * Removes a job from the list. Discarding a pending add/remove job is how a
 * staged stream change is un-staged — the workspace's derived marks vanish
 * with it. Also backs "Dismiss" on finished (done/failed) cards, where the
 * removal is mere housekeeping: nothing is undone, outputs stay on disk.
 *
 * @param id - The job to discard.
 */
export function discardJob(id: string): void {
  void api.discardJob(id);
}

/** Runs every pending job, oldest first (main's serial queue admits one at a time). */
export function runAllJobs(): void {
  void api.runAllJobs();
}

/**
 * Removes every successfully finished (`done`) job at once — the Jobs
 * screen's "Clear finished". Failed jobs deliberately stay: a failure still
 * needs a decision (Retry, or an explicit per-card Dismiss). Like the
 * per-card Dismiss, nothing is undone — outputs stay on disk.
 */
export function dismissDoneJobs(): void {
  void api.dismissDoneJobs();
}

/** The job actions, as one stable object for {@link useJobActions}. */
const JOB_ACTIONS = {
  runJob,
  cancelJob,
  retryJob,
  discardJob,
  runAllJobs,
  dismissDoneJobs,
} as const;

/**
 * The job ids in list order (newest first). Subscribes to id changes only —
 * a job's own changes don't re-render the list, just the affected card via
 * {@link useJob}.
 *
 * @returns The current job ids.
 */
export function useJobIds(): readonly string[] {
  return useAtomValue(jobIdsAtom);
}

/**
 * One job by id — re-renders only when THAT job changes.
 *
 * @param id - The job id (from {@link useJobIds}).
 * @returns The job, or `undefined` after it is discarded.
 */
export function useJob(id: string): Job | undefined {
  return useAtomValue(jobFamily(id));
}

/** What {@link useJobsSummary} returns. */
export type JobsSummary = {
  /** Active (pending + queued + running) jobs — the nav-rail badge count. */
  badgeCount: number;
  /** Jobs waiting to run (pending + queued). */
  pendingCount: number;
  /** Jobs currently running. */
  runningCount: number;
  /** The newest running job, for the status bar's live progress. */
  runningJob: Job | undefined;
};

/**
 * Aggregate job counts for the app shell (nav-rail badge, status bar). The
 * status bar formats its own text from these — state never exports
 * preformatted strings.
 *
 * @returns The current {@link JobsSummary}.
 */
export function useJobsSummary(): JobsSummary {
  return {
    badgeCount: useAtomValue(badgeCountAtom),
    pendingCount: useAtomValue(pendingCountAtom),
    runningCount: useAtomValue(runningCountAtom),
    runningJob: useAtomValue(runningJobAtom),
  };
}

/**
 * Whether any job is waiting in `pending` — gates the Jobs screen's "Run all"
 * button (queued jobs don't count: they are already set to run).
 *
 * @returns `true` while at least one job is `pending`.
 */
export function useHasPendingJobs(): boolean {
  return useAtomValue(hasPendingJobsAtom);
}

/**
 * Whether any job is successfully finished — gates the Jobs screen's
 * "Clear finished" button, which only sweeps `done` jobs (failed ones stay
 * until retried or dismissed individually).
 *
 * @returns `true` while at least one job is `done`.
 */
export function useHasDoneJobs(): boolean {
  return useAtomValue(hasDoneJobsAtom);
}

/** What {@link useJobActions} returns. */
export type JobActions = typeof JOB_ACTIONS;

/**
 * The job actions for components (Run/Cancel/Retry/Discard buttons, "Run
 * all"). A stable object — safe to destructure in render.
 *
 * @returns The {@link JobActions}.
 */
export function useJobActions(): JobActions {
  return JOB_ACTIONS;
}
