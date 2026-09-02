import { atom, getDefaultStore, useAtomValue } from 'jotai';
import { atomFamily, selectAtom } from 'jotai/utils';

import type { Job, JobStatus } from '@renderer/shared/jobs';

import { createFakeJobRunner } from './private/fake-job-runner';
import { MOCK_JOBS } from './private/mock-jobs';

/**
 * Jobs state: the list of background ffmpeg operations, newest first.
 * PENDING (and queued/running) jobs double as the workspace's staged stream
 * changes — the streams panel derives its staged add/removal marks from this
 * list, so there is no separate "staged changes" store to keep in sync (see
 * "State management" in AGENTS.md).
 *
 * The mock lifecycle (`pending → running → done` with fake progress) is
 * driven by the fake job runner; real jobs arrive with the API in roadmap
 * step 5, whose IPC listeners will write to this atom the same way.
 */

/**
 * The job list, newest first — the single source of truth. State-layer
 * internal: components go through the hooks below, other state domains may
 * derive from it or write via the action functions.
 */
export const jobsAtom = atom<readonly Job[]>(MOCK_JOBS);

/** Statuses that count as "active" for the nav-rail badge. */
const ACTIVE_STATUSES: readonly JobStatus[] = ['pending', 'queued', 'running'];

/** Job ids in list order; only notifies when ids actually change. */
const jobIdsAtom = selectAtom(
  jobsAtom,
  (jobs) => jobs.map((job) => job.id),
  (a, b) => a.length === b.length && a.every((id, index) => id === b[index])
);

/**
 * One derived atom per job id. Progress ticks replace the list array, but
 * unchanged jobs keep their reference — so only the affected job's
 * subscribers re-render (why jotai was chosen, see AGENTS.md).
 */
const jobFamily = atomFamily((id: string) =>
  atom((get) => get(jobsAtom).find((job) => job.id === id))
);

/** Count of active (pending/queued/running) jobs — the nav-rail badge. */
const badgeCountAtom = atom(
  (get) =>
    get(jobsAtom).filter((job) => ACTIVE_STATUSES.includes(job.status)).length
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

const store = getDefaultStore();
const runner = createFakeJobRunner(jobsAtom);

/**
 * Adds a job to the top of the list. Used by the workspace/subtitle-editing
 * staging actions; callable from outside React (like the future IPC glue).
 *
 * @param job - The job to add (usually `pending`, from a job factory).
 */
export function enqueueJob(job: Job): void {
  store.set(jobsAtom, [job, ...store.get(jobsAtom)]);
}

/**
 * Runs a pending/failed job: `running`, or `queued` when the "max parallel
 * jobs" cap is reached.
 *
 * @param id - The job to run.
 */
export function runJob(id: string): void {
  runner.start(id);
}

/**
 * Cancels a running job back to `pending` and promotes queued jobs.
 *
 * @param id - The job to cancel.
 */
export function cancelJob(id: string): void {
  runner.cancel(id);
}

/**
 * Retries a failed job — same admission rules as {@link runJob}.
 *
 * @param id - The job to retry.
 */
export function retryJob(id: string): void {
  runner.start(id);
}

/**
 * Removes a job from the list. Discarding a pending add/remove job is how a
 * staged stream change is un-staged — the workspace's derived marks vanish
 * with it.
 *
 * @param id - The job to discard.
 */
export function discardJob(id: string): void {
  runner.stopTicking(id);
  store.set(
    jobsAtom,
    store.get(jobsAtom).filter((job) => job.id !== id)
  );
  jobFamily.remove(id);
  runner.promoteQueued();
}

/** Runs every pending job, oldest first, respecting the parallelism cap. */
export function runAllJobs(): void {
  const pendingIds = store
    .get(jobsAtom)
    .filter((job) => job.status === 'pending')
    .map((job) => job.id)
    .reverse();
  for (const id of pendingIds) runner.start(id);
}

/** The job actions, as one stable object for {@link useJobActions}. */
const JOB_ACTIONS = {
  runJob,
  cancelJob,
  retryJob,
  discardJob,
  runAllJobs,
} as const;

/**
 * The job ids in list order (newest first). Subscribes to id changes only —
 * progress ticks don't re-render the list, just the affected card via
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
