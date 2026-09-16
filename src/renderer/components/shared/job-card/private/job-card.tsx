import type { FC, ReactNode } from 'react';

import { Button } from '@renderer/components/ui/button';
import { Card } from '@renderer/components/ui/card';
import { Code } from '@renderer/components/ui/code';
import { ExecutionLog } from '@renderer/components/ui/execution-log';
import { FileInfo } from '@renderer/components/ui/file-info';
import {
  CancelJobIcon,
  CloseIcon,
  DiscardIcon,
  EditIcon,
  RetryIcon,
  RunJobIcon,
  ShowInFolderIcon,
} from '@renderer/components/ui/icons';
import { ProgressBar } from '@renderer/components/ui/progress-bar';
import { Tag } from '@renderer/components/ui/tag';
import type { Job } from '@shared/jobs';
import { fileBaseName } from '@shared/utils/file-path';
import { formatJobDuration } from '@shared/utils/format';

import { AddStreamJobBody } from './add-stream-job';
import { ExtractStreamJobBody } from './extract-stream-job';
import { RemoveStreamJobBody } from './remove-stream-job';

/**
 * Props for {@link JobCard}. Every action callback is optional and gates its
 * button: an omitted callback hides that action — how a parent keeps a
 * not-yet-implemented action (e.g. "Show in folder" until the real jobs API
 * lands) off the card without the component knowing why.
 */
export type JobCardProps = {
  /** The job to render ({@link Job}). */
  job: Job;
  /** Pending only: called by "Run now". */
  onRun?: () => void;
  /** Pending/queued only: called by "Discard". */
  onDiscard?: () => void;
  /** Running only: called by "Cancel". */
  onCancel?: () => void;
  /** Failed only: called by "Retry". */
  onRetry?: () => void;
  /** Done only: called by "Show in folder". */
  onShowInFolder?: () => void;
  /** Done extract-stream subtitle jobs only: called by "Open in editor". */
  onOpenInEditor?: () => void;
  /**
   * Done/failed only: called by "Dismiss" — clears the card from the list.
   * Unlike Discard (cancelling a pending intent), dismissal undoes nothing.
   */
  onDismiss?: () => void;
};

/** The card headline for a job (`Extract stream #4 → sample.eng.srt`). */
function jobTitle(job: Job): string {
  const output = fileBaseName(job.input.outputPath);
  switch (job.type) {
    case 'extract-stream':
      return `Extract stream #${job.input.stream.index} → ${output}`;
    case 'add-stream':
      return `Add ${job.input.file.name} → ${output}`;
    case 'remove-stream':
      return `Remove stream #${job.input.stream.index} → ${output}`;
  }
}

/** The type-specific summary line content — the factory dispatch. */
function jobBody(job: Job): ReactNode {
  switch (job.type) {
    case 'extract-stream':
      return <ExtractStreamJobBody job={job} />;
    case 'add-stream':
      return <AddStreamJobBody job={job} />;
    case 'remove-stream':
      return <RemoveStreamJobBody job={job} />;
  }
}

/**
 * One job on the Jobs screen. Factory/dispatcher component: renders the
 * shared shell (title, status tag, per-status actions, the SOURCE file it
 * targets, ffmpeg command, progress, collapsible log) and switches on
 * `job.type` for the summary line — see "Job cards — factory pattern" in
 * AGENTS.md. The source file is the shell's job, not the per-type bodies':
 * every `Job` variant has one, and a finished card outlives the file it
 * came from (opening another file discards only STAGED jobs), so each card
 * must stay attributable at a glance — via `ui/file-info`, the one way files
 * are labeled in the app.
 *
 * @param props - {@link JobCardProps}.
 * @returns The rendered job card.
 */
export const JobCard: FC<JobCardProps> = ({
  job,
  onRun,
  onDiscard,
  onCancel,
  onRetry,
  onShowInFolder,
  onOpenInEditor,
  onDismiss,
}) => {
  const canOpenInEditor =
    job.type === 'extract-stream' && job.input.stream.type === 'subtitle';

  return (
    <Card>
      <div className="flex flex-col gap-1.5">
        <header className="flex items-center gap-2">
          <b className="min-w-0 truncate text-sm text-ink">{jobTitle(job)}</b>
          <Tag variant={job.status}>{job.status}</Tag>
          <span className="grow" />
          {job.status === 'pending' && onRun && (
            <Button variant="primary" size="sm" onClick={onRun}>
              <RunJobIcon size={13} />
              Run now
            </Button>
          )}
          {(job.status === 'pending' || job.status === 'queued') &&
            onDiscard && (
              <Button variant="danger" size="sm" onClick={onDiscard}>
                <DiscardIcon size={13} />
                Discard
              </Button>
            )}
          {job.status === 'running' && onCancel && (
            <Button size="sm" onClick={onCancel}>
              <CancelJobIcon size={13} />
              Cancel
            </Button>
          )}
          {job.status === 'done' && canOpenInEditor && onOpenInEditor && (
            <Button size="sm" onClick={onOpenInEditor}>
              <EditIcon size={13} />
              Open in editor
            </Button>
          )}
          {job.status === 'done' && onShowInFolder && (
            <Button size="sm" onClick={onShowInFolder}>
              <ShowInFolderIcon size={13} />
              Show in folder
            </Button>
          )}
          {job.status === 'failed' && onRetry && (
            <Button size="sm" onClick={onRetry}>
              <RetryIcon size={13} />
              Retry
            </Button>
          )}
          {(job.status === 'done' || job.status === 'failed') && onDismiss && (
            <Button size="sm" onClick={onDismiss}>
              <CloseIcon size={13} />
              Dismiss
            </Button>
          )}
        </header>
        <div className="flex items-baseline gap-1.5 text-xs text-ink-soft">
          <span>Source</span>
          <FileInfo file={job.input.source} />
        </div>
        <div className="font-mono text-[11px] text-ink-soft">
          {jobBody(job)}
          {job.status === 'done' &&
            job.elapsed !== undefined &&
            ` · finished in ${formatJobDuration(job.elapsed)}`}
        </div>
        {job.command && <Code block>{job.command}</Code>}
        {job.status === 'running' && (
          <ProgressBar
            value={job.progress?.percent}
            indeterminate={job.progress?.percent === undefined}
          />
        )}
        {job.status === 'failed' && job.error && (
          <p className="font-mono text-[11px] text-danger">
            {job.error.excerpt}
          </p>
        )}
        {job.log && <ExecutionLog>{job.log}</ExecutionLog>}
      </div>
    </Card>
  );
};
