import { plural } from '@shared/utils/plural';

/**
 * Formats the app shell's background-jobs summary from the running and
 * pending job counts (`2, 1` → `2 jobs running · 1 pending`, `0, 3` →
 * `3 jobs pending`, `0, 0` → `no background jobs`).
 *
 * @param runningCount - Jobs currently running.
 * @param pendingCount - Jobs waiting to run (pending + queued).
 * @returns The formatted summary; never empty.
 */
export function formatJobsStatus(
  runningCount: number,
  pendingCount: number
): string {
  if (runningCount === 0 && pendingCount === 0) {
    return 'no background jobs';
  }
  if (pendingCount === 0) {
    return `${runningCount} ${plural(runningCount, 'job', 'jobs')} running`;
  }
  if (runningCount === 0) {
    return `${pendingCount} ${plural(pendingCount, 'job', 'jobs')} pending`;
  }

  return `${runningCount} ${plural(runningCount, 'job', 'jobs')} running · ${pendingCount} pending`;
}
