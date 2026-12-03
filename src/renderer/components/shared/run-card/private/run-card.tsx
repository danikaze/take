import { useEffect, useState } from 'react';
import type { FC, ReactNode } from 'react';

import { Button } from '@renderer/components/ui/button';
import { Card } from '@renderer/components/ui/card';
import { Code } from '@renderer/components/ui/code';
import { ExecutionLog } from '@renderer/components/ui/execution-log';
import { FileInfo } from '@renderer/components/ui/file-info';
import {
  CancelJobIcon,
  CloseIcon,
  CopyIcon,
  DiscardIcon,
  RetryIcon,
  RunJobIcon,
} from '@renderer/components/ui/icons';
import { ProgressBar } from '@renderer/components/ui/progress-bar';
import { Tag } from '@renderer/components/ui/tag';
import type { TagVariant } from '@renderer/components/ui/tag';
import { Tooltip } from '@renderer/components/ui/tooltip';
import type { Run, RunStatus } from '@shared/jobs';
import {
  formatJobDuration,
  formatRunRemainingTime,
} from '@shared/utils/format';

/**
 * Props for {@link RunCard}. Every action callback is optional and gates its
 * button: an omitted callback hides that action.
 */
export type RunCardProps = {
  /** The run to render ({@link Run}). */
  run: Run;
  /** Opens the run source's containing folder. */
  onOpenSourceFolder?: () => void;
  /** The run's job rows (`shared/job-row`), in the run's order. */
  children: ReactNode;
  /** Planned only: called by "Run now" — the whole run. */
  onRun?: () => void;
  /** Planned only: discards every job in a multi-job run. */
  onDiscardAll?: () => void;
  /** Queued/running only: called by "Cancel". */
  onCancel?: () => void;
  /** Failed only: called by "Retry". */
  onRetry?: () => void;
  /** Offers another version when the managed build may be incompatible. */
  onChooseFfmpegVersion?: () => void;
  /**
   * Done/failed only: called by "Dismiss" — clears the run and its jobs
   * from the list. Nothing is undone.
   */
  onDismiss?: () => void;
};

/**
 * The status a run shows: a `planned` run reads as `pending`, the word the
 * rest of the shell uses for jobs waiting to run (the status bar's
 * "2 jobs pending").
 */
function statusLabel(status: RunStatus): TagVariant & string {
  return status === 'planned' ? 'pending' : status;
}

/**
 * One run on the Jobs screen: the card of one ffmpeg invocation — its
 * status, the SOURCE file it reads (every run has one, and a finished run
 * outlives the file it came from, so the card stays attributable at a
 * glance through `ui/file-info`), the run-level actions, its jobs as rows
 * (`children`), the command line, the progress bar while running, the
 * error excerpt when failed, and the collapsible log. See "Run cards and
 * job rows" in AGENTS.md.
 *
 * @param props - {@link RunCardProps}.
 * @returns The rendered run card.
 */
export const RunCard: FC<RunCardProps> = ({
  run,
  onOpenSourceFolder,
  children,
  onRun,
  onDiscardAll,
  onCancel,
  onRetry,
  onChooseFfmpegVersion,
  onDismiss,
}) => {
  const status = statusLabel(run.status);
  const isActive = run.status === 'queued' || run.status === 'running';
  const isFinished = run.status === 'done' || run.status === 'failed';

  return (
    <Card>
      <div className="flex flex-col gap-1.5">
        <header className="flex items-center gap-2">
          <Tag variant={status}>{status}</Tag>
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-ink-soft">
            <span>Source</span>
            <FileInfo
              file={run.source}
              align="center"
              onOpenFolder={onOpenSourceFolder}
            />
          </span>
          {run.status === 'done' && run.elapsed !== undefined && (
            <span className="text-xs whitespace-nowrap text-ink-soft">
              finished in {formatJobDuration(run.elapsed)}
            </span>
          )}
          <span className="grow" />
          {run.status === 'planned' &&
            run.jobIds.length > 1 &&
            onDiscardAll && (
              <Button variant="danger" size="sm" onClick={onDiscardAll}>
                <DiscardIcon size={13} />
                Discard all
              </Button>
            )}
          {run.status === 'planned' && onRun && (
            <Button variant="primary" size="sm" onClick={onRun}>
              <RunJobIcon size={13} />
              Run now
            </Button>
          )}
          {isActive && onCancel && (
            <Button size="sm" onClick={onCancel}>
              <CancelJobIcon size={13} />
              Cancel
            </Button>
          )}
          {run.status === 'failed' && onRetry && (
            <Button size="sm" onClick={onRetry}>
              <RetryIcon size={13} />
              Retry
            </Button>
          )}
          {isFinished && onDismiss && (
            <Button size="sm" onClick={onDismiss}>
              <CloseIcon size={13} />
              Dismiss
            </Button>
          )}
        </header>
        <ul className="divide-y divide-line-soft">{children}</ul>
        {run.command && <RunCommand key={run.command} command={run.command} />}
        {run.status === 'running' && (
          <>
            <ProgressBar
              value={run.progress?.percent}
              indeterminate={run.progress?.percent === undefined}
            />
            <RunRemainingTime
              key={run.startedAt}
              startedAt={run.startedAt}
              percent={run.progress?.percent}
            />
          </>
        )}
        {run.status === 'failed' && run.error && (
          <p className="font-mono text-[11px] text-danger select-text">
            {run.error.excerpt}
          </p>
        )}
        {onChooseFfmpegVersion && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
            <span>
              If this build is incompatible, try an earlier stable release.
            </span>
            <Button size="sm" onClick={onChooseFfmpegVersion}>
              Choose FFmpeg version
            </Button>
          </div>
        )}
        {run.log && <ExecutionLog>{run.log}</ExecutionLog>}
      </div>
    </Card>
  );
};

/** Refreshes the estimate independently of the command, log, and job rows. */
const RunRemainingTime: FC<{ startedAt?: number; percent?: number }> = ({
  startedAt,
  percent,
}) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (startedAt === undefined) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  return (
    <p className="text-xs text-ink-soft tabular-nums">
      {formatRunRemainingTime(percent, startedAt, now)}
    </p>
  );
};

/** Displays the full command and copies it verbatim to the clipboard. */
const RunCommand: FC<{ command: string }> = ({ command }) => {
  const [feedback, setFeedback] = useState<{ message: string }>();

  useEffect(() => {
    if (!feedback) return;
    const timeout = window.setTimeout(() => setFeedback(undefined), 3000);
    return () => window.clearTimeout(timeout);
  }, [feedback]);

  /** Writes the command and reports the clipboard result. */
  async function copyCommand(): Promise<void> {
    try {
      await navigator.clipboard.writeText(command);
      setFeedback({ message: 'Command copied to the clipboard' });
    } catch {
      setFeedback({ message: 'Could not copy command' });
    }
  }

  return (
    <div className="flex items-start rounded-md border border-line-soft bg-app">
      <Code block className="min-w-0 grow border-transparent select-text">
        {command}
      </Code>
      <Tooltip
        content={feedback?.message ?? 'Copy command'}
        align="end"
        className="m-0.5 shrink-0"
      >
        <Button
          variant="ghost"
          size="sm"
          square
          ariaLabel="Copy command"
          onClick={() => void copyCommand()}
        >
          <CopyIcon size={13} />
        </Button>
      </Tooltip>
      <span className="sr-only" role="status">
        {feedback?.message}
      </span>
    </div>
  );
};
