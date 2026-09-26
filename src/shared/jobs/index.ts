import { isFileDescriptor, isStreamDescriptor } from '@shared/media';
import type { FileDescriptor, StreamDescriptor } from '@shared/media';
import type { Bytes, Milliseconds, Seconds } from '@shared/types';
import { isOneOf } from '@shared/utils/one-of';

/**
 * Job data types shared by every side of the app: the background ffmpeg
 * operations the main process's job manager owns (`src/main/jobs`), the
 * renderer mirrors in `state/jobs`, and the Jobs screen renders as cards.
 * Pending structural jobs double as the workspace's staged stream changes
 * (see "State management" in AGENTS.md). Design: roadmap 5.4 and 5.7.
 */

/** Lifecycle state of a job (matches the `Tag` status variants). */
export type JobStatus = 'pending' | 'queued' | 'running' | 'done' | 'failed';

/**
 * Statuses that count as "active" — not yet finished (`done`/`failed`): a
 * structural job in one of these doubles as a staged stream change (see
 * "State management" in AGENTS.md), and it's also what the nav-rail badge and
 * the job manager's dedup counts. ONE shared list so main's dedup, the
 * renderer's staged marks, and the badge count can't drift apart.
 */
export const ACTIVE_JOB_STATUSES: readonly JobStatus[] = [
  'pending',
  'queued',
  'running',
];

/**
 * What each job type operates on, keyed by {@link JobType}. Every input names
 * its `source` — the file the job reads; the card shell labels every card
 * with it, since finished jobs outlive the file they came from — and its
 * `outputPath`, the file it produces: NEVER the source (see "Product
 * principles" in AGENTS.md).
 */
export type JobInputs = {
  /** Extract one stream into its own file. */
  'extract-stream': {
    /** The file the stream is extracted from. */
    source: FileDescriptor;
    /** The stream being extracted (`index` is ffmpeg's `-map 0:<index>`). */
    stream: StreamDescriptor;
    /** Path of the produced file (e.g. `…/sample.eng.srt`). */
    outputPath: string;
  };
  /** Remux with an external file added as a new stream. */
  'add-stream': {
    /** The file receiving the new stream. */
    source: FileDescriptor;
    /** The external file being added (subtitle or audio). */
    file: FileDescriptor;
    /** Path of the produced file — the source's edited copy, never the source. */
    outputPath: string;
  };
  /** Remux with one stream removed. */
  'remove-stream': {
    /** The file the stream is removed from. */
    source: FileDescriptor;
    /** The stream being removed. */
    stream: StreamDescriptor;
    /** Path of the produced file — the source's edited copy, never the source. */
    outputPath: string;
  };
};

/** Kind of job — the {@link Job} discriminant values. */
export type JobType = keyof JobInputs;

/**
 * What a caller passes to create a job of each type: the {@link JobInputs}
 * entry minus `outputPath`, which the job manager derives (roadmap 5.5).
 */
export type JobSpecs = {
  [T in JobType]: Omit<JobInputs[T], 'outputPath'>;
};

/** A produced file — what every job type reports on `done` today. */
export type JobOutput = {
  /** Path of the produced file. */
  outputPath: string;
  /** Size of the produced file, once known. */
  size?: Bytes;
};

/** What each job type reports when it finishes, keyed by {@link JobType}. */
export type JobResults = {
  /** The extracted stream's file. */
  'extract-stream': JobOutput;
  /** The remuxed copy. */
  'add-stream': JobOutput;
  /** The remuxed copy. */
  'remove-stream': JobOutput;
};

/**
 * Progress of a running job — ONE shape for every type: every ffmpeg run
 * reports the same fields (its `-progress` output) and the UI has one
 * progress bar. All fields optional; an omitted `percent` renders the bar
 * indeterminate.
 */
export type JobProgress = {
  /** Completion percentage (0–100). */
  percent?: number;
  /** Position reached in the output. */
  outTime?: Milliseconds;
  /** Processing speed relative to real time (`31.2` = 31.2×). */
  speed?: number;
};

/** Why a job failed — the runner's classification (roadmap 5.1 A). */
export type JobErrorKind =
  /** The configured binary could not be started (a rotted path: spawn `ENOENT`). */
  | 'binary-missing'
  /** The process could not be spawned for another reason. */
  | 'spawn'
  /** The process ran and exited with a non-zero code — or with zero but without writing an output. */
  | 'exit'
  /** An output already existed and the run carried no consent to replace it (roadmap 5.5). */
  | 'output-exists';

/** A failed job's error — ONE shape for every type, like {@link JobProgress}. */
export type JobError = {
  /** The failure's classification. */
  kind: JobErrorKind;
  /** The process exit code (`exit` only). */
  exitCode?: number;
  /** Short excerpt for the card — the stderr tail. */
  excerpt: string;
};

/**
 * A job of one type: identity and lifecycle state, its typed input, and its
 * typed result once done. Use {@link Job} for "any job" — the union over the
 * types, so `switch (job.type)` narrows `input` and `result` together.
 *
 * @typeParam T - The job type.
 */
export type JobOf<T extends JobType> = {
  /** Unique job id, stable for the job's lifetime. */
  id: string;
  /** Discriminant. */
  type: T;
  /** Lifecycle state; decides the card's visuals and actions. */
  status: JobStatus;
  /** What the job operates on. */
  input: JobInputs[T];
  /**
   * The run executing this job while `queued`/`running`. Structural jobs on
   * the same source share one run (roadmap 5.4); unused by the UI today.
   */
  runId?: string;
  /** The full ffmpeg command line, shown verbatim when present. */
  command?: string;
  /** Raw ffmpeg output so far, shown in the collapsible log when present. */
  log?: string;
  /** Progress while `running`; omitted = not started, or indeterminate. */
  progress?: JobProgress;
  /** Why it failed, when `failed`. */
  error?: JobError;
  /** What it produced, when `done`. */
  result?: JobResults[T];
  /** How long the job took, shown when `done`. */
  elapsed?: Seconds;
};

/**
 * A background ffmpeg operation, discriminated on `type` — the distributive
 * union of every {@link JobOf}. The `JobCard` factory switches on it to
 * render the matching per-type body and actions.
 */
export type Job = { [T in JobType]: JobOf<T> }[JobType];

/** {@link Job} variant: extract one stream into its own file. */
export type ExtractStreamJob = JobOf<'extract-stream'>;

/** {@link Job} variant: remux with an external file added as a new stream. */
export type AddStreamJob = JobOf<'add-stream'>;

/** {@link Job} variant: remux with one stream removed. */
export type RemoveStreamJob = JobOf<'remove-stream'>;

/**
 * Job types that CHANGE a source file's structure. On the same source they
 * compile into ONE remux run producing one output (roadmap 5.4), and while
 * pending they double as the workspace's staged stream changes.
 */
export const STRUCTURAL_JOB_TYPES = [
  'add-stream',
  'remove-stream',
] as const satisfies readonly JobType[];

/** A {@link JobType} listed in {@link STRUCTURAL_JOB_TYPES}. */
export type StructuralJobType = (typeof STRUCTURAL_JOB_TYPES)[number];

/** A {@link Job} of a {@link StructuralJobType}. */
export type StructuralJob = Extract<Job, { type: StructuralJobType }>;

/**
 * Whether a job changes its source's structure (see
 * {@link STRUCTURAL_JOB_TYPES}).
 *
 * @param job - The job to classify.
 * @returns `true` for add/remove-stream jobs.
 */
export function isStructuralJob(job: Job): job is StructuralJob {
  return (STRUCTURAL_JOB_TYPES as readonly string[]).includes(job.type);
}

/** Every {@link JobType}, for runtime checks. */
export const JOB_TYPES = [
  'extract-stream',
  'add-stream',
  'remove-stream',
] as const satisfies readonly JobType[];

/**
 * Whether an untrusted value names a job type.
 *
 * @param value - The candidate (an IPC argument).
 * @returns `true` when `value` is a {@link JobType}.
 */
export const isJobType = isOneOf(JOB_TYPES);

/**
 * Whether an untrusted value is a usable {@link JobSpecs} entry for `type`:
 * a `source` file descriptor plus the type's own field (`stream` or
 * `file`). Main runs it on every `jobs.create` argument.
 *
 * @typeParam T - The job type.
 * @param type - The job type the spec is meant for.
 * @param spec - The candidate (an IPC argument).
 * @returns `true` when `spec` may create a job of `type`.
 */
export function isJobSpec<T extends JobType>(
  type: T,
  spec: unknown
): spec is JobSpecs[T] {
  if (typeof spec !== 'object' || spec === null) return false;
  const candidate = spec as Record<string, unknown>;
  if (!isFileDescriptor(candidate.source)) return false;
  switch (type as JobType) {
    case 'extract-stream':
    case 'remove-stream':
      return isStreamDescriptor(candidate.stream);
    case 'add-stream':
      return isFileDescriptor(candidate.file);
  }
}
