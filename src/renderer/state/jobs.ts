import { atom, getDefaultStore, useAtomValue } from 'jotai';
import { atomFamily } from 'jotai-family';
import { selectAtom } from 'jotai/utils';

import type { Job, JobStatus } from '@renderer/shared/jobs';

import { readAppInfo } from './app-info';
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
 * derive from it or write via the action functions. Starts empty; the two
 * mock seed jobs are populated async, right below, only for a non-packaged
 * run (see that call for why).
 */
export const jobsAtom = atom<readonly Job[]>([]);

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
const runner = createFakeJobRunner(jobsAtom);

/**
 * Seeds the two mock jobs for every non-packaged run (dev, and the unpacked
 * `npm run build` run the e2e suite launches) — never for a real user's
 * install. Same gate, same rationale and trade-off, as `loadDemoMedia` in
 * `state/workspace.ts` (`AppInfo.isPackaged`, NOT a build-time flag — see
 * AGENTS.md roadmap 3.13): fire-and-forget here since `jobsAtom`'s initial
 * value can't itself be async, so the list briefly starts empty and the
 * mock jobs pop in once the (fast, cached) check resolves.
 */
void readAppInfo().then((info) => {
  if (!info.isPackaged) store.set(jobsAtom, MOCK_JOBS);
});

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
 * with it. Also backs "Dismiss" on finished (done/failed) cards, where the
 * removal is mere housekeeping: nothing is undone, outputs stay on disk.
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

/**
 * Removes every successfully finished (`done`) job at once — the Jobs
 * screen's "Clear finished". Failed jobs deliberately stay: a failure still
 * needs a decision (Retry, or an explicit per-card Dismiss). Like the
 * per-card Dismiss, nothing is undone — outputs stay on disk.
 */
export function dismissDoneJobs(): void {
  const jobs = store.get(jobsAtom);
  const done = jobs.filter((job) => job.status === 'done');
  if (done.length === 0) return;
  store.set(
    jobsAtom,
    jobs.filter((job) => job.status !== 'done')
  );
  for (const job of done) jobFamily.remove(job.id);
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
