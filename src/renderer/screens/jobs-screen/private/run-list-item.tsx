import type { FC } from 'react';

import { JobRow } from '@renderer/components/shared/job-row';
import { RunCard } from '@renderer/components/shared/run-card';
import { useFfmpegStatus } from '@renderer/state/ffmpeg';
import { openFfmpegManager } from '@renderer/state/ffmpeg-install';
import { useJobActions, useRun, useRunJobs } from '@renderer/state/jobs';
import { openPathFolder } from '@renderer/state/path';
import { canRunOnly } from '@shared/jobs';

/** Props for {@link RunListItem}. */
export type RunListItemProps = {
  /** Id of the run to render (from `useRunIds`). */
  id: string;
};

/**
 * One entry of the Jobs screen: subscribes to a single run by id — so
 * progress ticks re-render only the affected card, never the list (see
 * "State management" in AGENTS.md) — and wires the jobs-domain actions into
 * the `RunCard`'s run-level buttons and its `JobRow`s' job-level ones. "Run
 * only this" appears on a row only when the run holds another output
 * (`canRunOnly`); "Show in folder" and "Open in editor" are deliberately not
 * wired yet (they need an API of their own), and `JobRow` hides an action
 * whose callback is omitted.
 *
 * @param props - {@link RunListItemProps}.
 * @returns The rendered run card, or `null` once the run is removed.
 */
export const RunListItem: FC<RunListItemProps> = ({ id }) => {
  const run = useRun(id);
  const ffmpeg = useFfmpegStatus()?.ffmpeg;
  const jobs = useRunJobs(run?.jobIds ?? []);
  const {
    runNow,
    runOnly,
    cancelRun,
    retryRun,
    discardJob,
    discardPlannedRuns,
    dismissRun,
  } = useJobActions();

  if (!run) return null;

  const error = run.error;
  const couldBeIncompatible =
    run.status === 'failed' &&
    ffmpeg?.managed &&
    (error?.kind === 'spawn' ||
      (error?.kind === 'exit' &&
        /unknown (?:encoder|decoder|filter|format)|no such filter|unrecognized option|option not found/i.test(
          error.excerpt
        )));

  return (
    <RunCard
      run={run}
      onOpenSourceFolder={() => openPathFolder(run.source.path)}
      onRun={() => runNow(id)}
      onDiscardAll={() => discardPlannedRuns(id)}
      onCancel={() => cancelRun(id)}
      onRetry={() => retryRun(id)}
      onChooseFfmpegVersion={
        couldBeIncompatible ? openFfmpegManager : undefined
      }
      onDismiss={() => dismissRun(id)}
    >
      {jobs.map((job) => (
        <li key={job.id}>
          <JobRow
            job={job}
            onRunOnly={
              canRunOnly(job, jobs) ? () => runOnly(job.id) : undefined
            }
            onDiscard={() => discardJob(job.id)}
          />
        </li>
      ))}
    </RunCard>
  );
};
