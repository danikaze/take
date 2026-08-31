import type { StreamDescriptor } from '@renderer/components/shared/stream-list-item';
import type { FileDescriptor } from '@renderer/components/ui/file-info';
import type { Seconds } from '@shared/types';

/** Lifecycle state of a job (matches the `Tag` status variants). */
export type JobStatus = 'pending' | 'queued' | 'running' | 'done' | 'failed';

/**
 * Fields common to every {@link Job} variant. Each variant adds its `type`
 * discriminant plus the typed inputs of that operation. Mock-UI stand-in for
 * the real jobs API types (roadmap step 5).
 */
type JobBase = {
  /** Unique job id. */
  id: string;
  /** Lifecycle state; decides the card's visuals and actions. */
  status: JobStatus;
  /** The full ffmpeg command line, shown verbatim when present. */
  command?: string;
  /** Raw ffmpeg output so far, shown in the collapsible log when present. */
  log?: string;
  /** Progress percentage (0–100) while `running`; omitted = indeterminate. */
  progress?: number;
  /** Short error excerpt, shown when `failed`. */
  error?: string;
  /** How long the job took, shown when `done`. */
  elapsed?: Seconds;
};

/** {@link Job} variant: extract one stream into its own file. */
export type ExtractStreamJob = JobBase & {
  /** Discriminant. */
  type: 'extract-stream';
  /** The file the stream is extracted from. */
  source: FileDescriptor;
  /** The stream being extracted. */
  stream: StreamDescriptor;
  /** Name of the produced file (e.g. `sample.eng.srt`). */
  outputName: string;
};

/** {@link Job} variant: remux with an external file added as a new stream. */
export type AddStreamJob = JobBase & {
  /** Discriminant. */
  type: 'add-stream';
  /** The file receiving the new stream. */
  source: FileDescriptor;
  /** The external file being added (subtitle or audio). */
  file: FileDescriptor;
  /** Name of the produced file (never the source — see product principles). */
  outputName: string;
};

/** {@link Job} variant: remux with one stream removed. */
export type RemoveStreamJob = JobBase & {
  /** Discriminant. */
  type: 'remove-stream';
  /** The file the stream is removed from. */
  source: FileDescriptor;
  /** The stream being removed. */
  stream: StreamDescriptor;
  /** Name of the produced file (never the source — see product principles). */
  outputName: string;
};

/**
 * A background ffmpeg operation, discriminated on `type`. The {@link import('./job-card').JobCard}
 * factory switches on it to render the matching per-type body and actions.
 */
export type Job = ExtractStreamJob | AddStreamJob | RemoveStreamJob;

/** Kind of job — the {@link Job} discriminant values. */
export type JobType = Job['type'];
