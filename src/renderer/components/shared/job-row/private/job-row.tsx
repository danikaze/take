import type { FC, ReactNode } from 'react';

import { Button } from '@renderer/components/ui/button';
import {
  DiscardIcon,
  EditIcon,
  RunJobIcon,
  ShowInFolderIcon,
} from '@renderer/components/ui/icons';
import type { Job } from '@shared/jobs';
import { fileBaseName } from '@shared/utils/file-path';

import { AddStreamJobBody } from './add-stream-job';
import { ExtractStreamJobBody } from './extract-stream-job';
import { RemoveStreamJobBody } from './remove-stream-job';

/**
 * Props for {@link JobRow}. Every action callback is optional and gates its
 * button: an omitted callback hides that action — how a parent keeps an
 * action off the row without the component knowing why (a "Run only this"
 * that would run the whole run anyway, a "Show in folder" not wired yet).
 */
export type JobRowProps = {
  /** The job to render ({@link Job}). */
  job: Job;
  /** Pending only: called by "Run only this" — this job's group, without the rest of its run. */
  onRunOnly?: () => void;
  /** Pending/queued only: called by "Discard". */
  onDiscard?: () => void;
  /** Done only: called by "Show in folder". */
  onShowInFolder?: () => void;
  /** Done extract-stream subtitle jobs only: called by "Open in editor". */
  onOpenInEditor?: () => void;
};

/** The row headline for a job (`Extract stream #4 → sample.eng.srt`). */
function jobTitle(job: Job): string {
  const output = fileBaseName(job.input.outputPath);
  switch (job.type) {
    case 'extract-stream':
      return `Extract stream #${job.input.stream.index} → ${output}`;
    case 'add-stream':
      if (job.input.replacesStream !== undefined)
        return `Edit subtitle #${job.input.replacesStream} → ${output}`;
      return `Add ${job.input.subtitleTitle ?? job.input.file.name} → ${output}`;
    case 'reorder-streams':
      return `${job.input.streamMetadata ? 'Update stream metadata' : job.input.streamTitles ? 'Organize streams' : 'Reorder streams'} → ${output}`;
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
      if (job.input.replacesStream !== undefined)
        return `${job.input.editedCues?.length ?? 0} cues`;
      return <AddStreamJobBody job={job} />;
    case 'reorder-streams':
      return [
        job.input.streamOrder.map((index) => `#${index}`).join(' → '),
        ...(job.input.streamTitles ?? []).map(([index, title]) =>
          title === '' ? `#${index} Clear title` : `#${index} ${title}`
        ),
      ].join(' · ');
    case 'remove-stream':
      return <RemoveStreamJobBody job={job} />;
  }
}

/**
 * One job inside a run card (`shared/run-card`): the headline, the
 * per-type summary line, and the job's own actions. Factory/dispatcher
 * component: it switches on `job.type` for the summary line — see "Run
 * cards and job rows" in AGENTS.md. The status, source, command, progress
 * and log are the RUN's and render on the card, not here.
 *
 * @param props - {@link JobRowProps}.
 * @returns The rendered job row.
 */
export const JobRow: FC<JobRowProps> = ({
  job,
  onRunOnly,
  onDiscard,
  onShowInFolder,
  onOpenInEditor,
}) => {
  const canOpenInEditor =
    job.type === 'extract-stream' && job.input.stream.type === 'subtitle';

  return (
    <div className="flex flex-col gap-0.5 py-1.5">
      <div className="flex items-center gap-2">
        <b className="min-w-0 truncate text-sm text-ink">{jobTitle(job)}</b>
        <span className="grow" />
        {job.status === 'pending' && onRunOnly && (
          <Button size="sm" onClick={onRunOnly}>
            <RunJobIcon size={13} />
            Run only this
          </Button>
        )}
        {(job.status === 'pending' || job.status === 'queued') && onDiscard && (
          <Button variant="danger" size="sm" onClick={onDiscard}>
            <DiscardIcon size={13} />
            Discard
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
      </div>
      <div className="font-mono text-[11px] text-ink-soft">{jobBody(job)}</div>
    </div>
  );
};
