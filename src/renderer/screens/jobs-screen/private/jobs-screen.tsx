import type { FC } from 'react';

import { Button } from '@renderer/components/ui/button';
import { EmptyState } from '@renderer/components/ui/empty-state';
import { CloseIcon, JobsIcon, RunJobIcon } from '@renderer/components/ui/icons';
import {
  useHasDoneJobs,
  useHasPendingJobs,
  useJobActions,
  useJobIds,
} from '@renderer/state/jobs';

import { JobListItem } from './job-list-item';

/**
 * The Jobs screen: the background ffmpeg operations as a list of job cards
 * (newest first) with per-status actions, "Run all" for the pending ones,
 * "Clear finished" for the successfully finished ones (failed jobs stay
 * until retried or dismissed individually), and a guidance empty state
 * until the first job arrives.
 *
 * @returns The rendered Jobs screen.
 */
export const JobsScreen: FC = () => {
  const jobIds = useJobIds();
  const hasPendingJobs = useHasPendingJobs();
  const hasDoneJobs = useHasDoneJobs();
  const { runAllJobs, dismissDoneJobs } = useJobActions();

  return (
    <section className="p-4">
      <header className="mb-1 flex max-w-205 items-center gap-2">
        <h1 className="text-lg font-semibold text-ink">Jobs</h1>
        <span className="grow" />
        {hasDoneJobs && (
          <Button size="sm" onClick={dismissDoneJobs}>
            <CloseIcon size={13} />
            Clear finished
          </Button>
        )}
        {hasPendingJobs && (
          <Button variant="primary" size="sm" onClick={runAllJobs}>
            <RunJobIcon size={13} />
            Run all
          </Button>
        )}
      </header>
      {jobIds.length === 0 ? (
        <EmptyState
          icon={<JobsIcon size={26} />}
          title="Nothing here yet"
          description={
            <>
              Open a media file in the <b>Workspace</b> tab and its operations
              (extract, apply changes, …) will show up here as background jobs.
            </>
          }
          className="max-w-205"
        />
      ) : (
        <>
          <p className="mb-3.5 text-xs text-ink-soft">
            Background ffmpeg operations. Jobs keep running while you continue
            working.
          </p>
          <ul className="flex max-w-205 flex-col gap-2.5">
            {jobIds.map((id) => (
              <li key={id}>
                <JobListItem id={id} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
};
