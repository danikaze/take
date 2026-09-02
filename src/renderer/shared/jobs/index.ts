import type { FileDescriptor, StreamDescriptor } from '@renderer/shared/media';
import type { Seconds } from '@shared/types';

/**
 * Renderer-wide job data types: the background ffmpeg operations the Jobs
 * screen renders and the `state/jobs` atoms hold. Mock-UI stand-ins for the
 * real jobs API contract arriving in roadmap step 5; they live in
 * `src/renderer/shared` (not `src/shared`) until that contract exists.
 */

/** Lifecycle state of a job (matches the `Tag` status variants). */
export type JobStatus = 'pending' | 'queued' | 'running' | 'done' | 'failed';

/**
 * Fields common to every {@link Job} variant. Each variant adds its `type`
 * discriminant plus the typed inputs of that operation.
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
 * A background ffmpeg operation, discriminated on `type`. The `JobCard`
 * factory switches on it to render the matching per-type body and actions,
 * and pending jobs double as the workspace's staged stream changes (see
 * "State management" in AGENTS.md).
 */
export type Job = ExtractStreamJob | AddStreamJob | RemoveStreamJob;

/** Kind of job — the {@link Job} discriminant values. */
export type JobType = Job['type'];
