import type { FC } from 'react';

import { JobCard } from '@renderer/components/shared/job-card';
import { useJob, useJobActions } from '@renderer/state/jobs';

/** Props for {@link JobListItem}. */
export type JobListItemProps = {
  /** Id of the job to render (from `useJobIds`). */
  id: string;
};

/**
 * One row of the Jobs screen: subscribes to a single job by id — so progress
 * ticks re-render only the affected card, never the list (see "State
 * management" in AGENTS.md) — and wires the jobs-domain actions into the
 * `JobCard`'s per-status buttons — Dismiss on finished cards reuses
 * `discardJob` (same removal; nothing is undone for done/failed jobs).
 * "Show in folder" and "Open in editor" are deliberately not wired yet: they
 * need the real jobs API (roadmap step 5), and `JobCard` hides an action
 * whose callback is omitted.
 *
 * @param props - {@link JobListItemProps}.
 * @returns The rendered job card, or `null` once the job is discarded.
 */
export const JobListItem: FC<JobListItemProps> = ({ id }) => {
  const job = useJob(id);
  const { runJob, cancelJob, retryJob, discardJob } = useJobActions();

  if (!job) return null;

  return (
    <JobCard
      job={job}
      onRun={() => runJob(id)}
      onDiscard={() => discardJob(id)}
      onCancel={() => cancelJob(id)}
      onRetry={() => retryJob(id)}
      onDismiss={() => discardJob(id)}
    />
  );
};
