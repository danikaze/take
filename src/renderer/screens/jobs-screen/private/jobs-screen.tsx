import type { FC } from 'react';

import { Button } from '@renderer/components/ui/button';
import { EmptyState } from '@renderer/components/ui/empty-state';
import {
  CloseIcon,
  DiscardIcon,
  JobsIcon,
  RunJobIcon,
} from '@renderer/components/ui/icons';
import {
  useHasDoneRuns,
  useHasMultiplePlannedRuns,
  useHasPlannedRuns,
  useJobActions,
  useRunIds,
} from '@renderer/state/jobs';

import { RunListItem } from './run-list-item';

/**
 * The Jobs screen: the background ffmpeg operations as a list of RUN cards
 * (newest first), each holding its jobs as rows — the compiler's grouping,
 * previewed with the command it will run (roadmap 5.12) — with run-level
 * actions, "Run all" for the planned runs, "Clear finished" for the
 * successfully finished ones (failed runs stay until retried or dismissed
 * individually), and a guidance empty state until the first job arrives.
 *
 * @returns The rendered Jobs screen.
 */
export const JobsScreen: FC = () => {
  const runIds = useRunIds();
  const hasPlannedRuns = useHasPlannedRuns();
  const hasDoneRuns = useHasDoneRuns();
  const hasMultiplePlannedRuns = useHasMultiplePlannedRuns();
  const { runAllJobs, discardPlannedRuns, dismissDoneRuns } = useJobActions();

  return (
    <section className="screen-body flex h-full flex-col overflow-y-auto">
      <header className="flex shrink-0 items-center gap-2">
        <h1 className="text-lg font-semibold text-ink">Jobs</h1>
        <span className="grow" />
        {hasDoneRuns && (
          <Button size="sm" onClick={dismissDoneRuns}>
            <CloseIcon size={13} />
            Clear finished
          </Button>
        )}
        {hasMultiplePlannedRuns && (
          <Button
            variant="danger"
            size="sm"
            onClick={() => discardPlannedRuns()}
          >
            <DiscardIcon size={13} />
            Discard all
          </Button>
        )}
        {hasPlannedRuns && (
          <Button variant="primary" size="sm" onClick={runAllJobs}>
            <RunJobIcon size={13} />
            Run all
          </Button>
        )}
      </header>
      {runIds.length === 0 ? (
        <EmptyState
          icon={<JobsIcon size={26} />}
          title="Nothing here yet"
          description={
            <>
              Open a media file in the <b>Workspace</b> tab and its operations
              (extract, apply changes, …) will show up here as background jobs.
            </>
          }
          className="grow"
        />
      ) : (
        <>
          <p className="text-xs text-ink-soft">
            Background ffmpeg operations, grouped into the runs that execute
            them together. Jobs keep running while you continue working.
          </p>
          <ul className="flex flex-col gap-2">
            {runIds.map((id) => (
              <li key={id}>
                <RunListItem id={id} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
};
