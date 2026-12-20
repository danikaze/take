import {
  EDITABLE_FLAGS,
  isFileDescriptor,
  isStreamDescriptor,
} from '@shared/media';
import type {
  FlagChanges,
  FileDescriptor,
  StreamDescriptor,
  SubtitleCue,
} from '@shared/media';
import {
  isSubtitleEncoding,
  type SubtitleEncoding,
} from '@shared/media/subtitle-encodings';
import type { Bytes, Milliseconds, Seconds } from '@shared/types';
import { isOneOf } from '@shared/utils/one-of';

/** An atomic change to one pending job; an absent revision means no job. */
export type PendingJobChange = {
  id: string;
  before?: Job;
  after?: Job;
};

/**
 * Job and run data types shared by every side of the app: the background
 * ffmpeg operations the main process's job manager owns (`src/main/jobs`),
 * the renderer mirrors in `state/jobs`, and the Jobs screen renders — one
 * card per RUN, its jobs as rows inside. A JOB is what the user stages and
 * acts on; a RUN is one ffmpeg invocation executing one or more jobs on a
 * source, with the process-side facts (command, progress, log, error).
 * Pending structural jobs double as the workspace's staged stream changes
 * (see "State management" in AGENTS.md). Design: roadmap 5.4, 5.7 and 5.12.
 */

/** Workspace revisions that can still be changed, including saved edits. */
export function isEditableJob(job: Job): boolean {
  return job.status === 'pending' || job.status === 'saved';
}

/** Failed revisions remain visible until retry, dismissal or replacement. */
export function isWorkspaceJob(job: Job): boolean {
  return (
    ACTIVE_JOB_STATUSES.includes(job.status) ||
    job.status === 'saved' ||
    job.workspaceFailure === true
  );
}

/** ISO 639-2 tag for merged subtitle tracks. */
export const MERGED_SUBTITLE_LANGUAGE = 'mul';

/** Lifecycle state of a job (matches the `Tag` status variants). */
export type JobStatus =
  'saved' | 'pending' | 'queued' | 'running' | 'done' | 'failed';

/**
 * Work waiting for execution or in progress. Saved edits have no run.
 */
export const ACTIVE_JOB_STATUSES: readonly JobStatus[] = [
  'pending',
  'queued',
  'running',
];

/**
 * What each job type operates on, keyed by {@link JobType}. Every input names
 * its `source` — the file the job reads; the run card labels every run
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
    /** In-memory subtitle content for an independent export of a staged merge. */
    cues?: readonly SubtitleCue[];
    /** Path of the produced file (e.g. `…/sample.eng.srt`). */
    outputPath: string;
  };
  /** Remux with an external file added as a new stream. */
  'add-stream': {
    /** The file receiving the new stream. */
    source: FileDescriptor;
    /** The external file being added (subtitle or audio). */
    file: FileDescriptor;
    /** Decode from the original staged file when this selection changes. */
    subtitleEncoding?: SubtitleEncoding;
    /** Saved edits to the staged subtitle, used in place of the original input. */
    editedCues?: readonly SubtitleCue[];
    /** Source index whose subtitle content this job replaces. */
    replacesStream?: number;
    /** Display title for a generated subtitle track. */
    subtitleTitle?: string;
    /** In-memory subtitle content, when the added stream was generated. */
    cues?: readonly SubtitleCue[];
    /** Path of the produced file — the source's edited copy, never the source. */
    outputPath: string;
  };
  /** Remux with a new stream order or metadata. */
  'reorder-streams': {
    source: FileDescriptor;
    streamOrder: readonly number[];
    defaultStreams: readonly number[];
    /** Title overrides by source index. An empty title clears the metadata. */
    streamTitles?: readonly (readonly [index: number, title: string])[];
    streamMetadata?: readonly StreamMetadataEdit[];
    addedStreamPlacements?: readonly AddedStreamPlacement[];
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
  'reorder-streams': JobOutput;
};

/**
 * Progress of a running run — ONE shape for every run: every ffmpeg
 * invocation reports the same fields (its `-progress` output) and the UI
 * has one progress bar. All fields optional; an omitted `percent` renders
 * the bar indeterminate.
 */
export type RunProgress = {
  /** Completion percentage (0–100). */
  percent?: number;
  /** Position reached in the output. */
  outTime?: Milliseconds;
  /** Processing speed relative to real time (`31.2` = 31.2×). */
  speed?: number;
};

/** Why a run failed — the runner's classification (roadmap 5.1 A). */
export type RunErrorKind =
  /** The configured binary could not be started (a rotted path: spawn `ENOENT`). */
  | 'binary-missing'
  /** The process could not be spawned for another reason. */
  | 'spawn'
  /** The process ran and exited with a non-zero code — or with zero but without writing an output. */
  | 'exit'
  /** An output already existed and the run carried no consent to replace it (roadmap 5.5). */
  | 'output-exists';

/** A failed run's error — ONE shape for every run, like {@link RunProgress}. */
export type RunError = {
  /** The failure's classification. */
  kind: RunErrorKind;
  /** The process exit code (`exit` only). */
  exitCode?: number;
  /** Short excerpt for the card — the stderr tail. */
  excerpt: string;
};

/**
 * A job of one type: identity and lifecycle state, its typed input, the run
 * it belongs to, and its typed result once done. Use {@link Job} for "any
 * job" — the union over the types, so `switch (job.type)` narrows `input`
 * and `result` together. The process-side facts (command, progress, log,
 * error, elapsed) live on its {@link Run}.
 *
 * @typeParam T - The job type.
 */
export type JobOf<T extends JobType> = {
  /** Unique job id, stable for the job's lifetime. */
  id: string;
  /** Discriminant. */
  type: T;
  /** Lifecycle state — its run's, `pending` for a `planned` run; decides the row's actions. */
  status: JobStatus;
  /** A failed structural revision still displayed in its original workspace. */
  workspaceFailure?: boolean;
  /** What the job operates on. */
  input: JobInputs[T];
  /**
   * Empty for saved workspace edits. Otherwise a pending job sits in a
   * `planned` run (the compiler's grouping, roadmap 5.12), an executing or
   * finished job in the run that executed it.
   */
  runId: string;
  /** What it produced, when `done`. */
  result?: JobResults[T];
};

/**
 * A background ffmpeg operation, discriminated on `type` — the distributive
 * union of every {@link JobOf}. The `JobRow` factory switches on it to
 * render the matching per-type body.
 */
export type Job = { [T in JobType]: JobOf<T> }[JobType];

/** {@link Job} variant: extract one stream into its own file. */
export type ExtractStreamJob = JobOf<'extract-stream'>;

/** {@link Job} variant: remux with an external file added as a new stream. */
export type AddStreamJob = JobOf<'add-stream'>;

/** {@link Job} variant: remux with one stream removed. */
export type RemoveStreamJob = JobOf<'remove-stream'>;

/**
 * Lifecycle state of a run: `planned` — its jobs are pending, grouped by
 * the compiler and previewable; `queued`/`running` — admitted; `done`/
 * `failed` — finished. A job's status follows its run's (`planned` reads
 * as `pending` on the job).
 */
export type RunStatus = 'planned' | 'queued' | 'running' | 'done' | 'failed';

/** Run statuses that are not finished — what the quit drain and Run all look at. */
export const ACTIVE_RUN_STATUSES: readonly RunStatus[] = [
  'planned',
  'queued',
  'running',
];

/**
 * One ffmpeg invocation over one source (roadmap 5.12): the unit that has
 * a command line, a process, progress, a log, an exit — the Jobs screen's
 * card, its jobs the rows inside. Main compiles the pending jobs into
 * `planned` runs (one per source by default, every output of the source in
 * one pass), previewing the real command; Run now admits one, "Run only
 * this" on a job splits it into a run of its own.
 */
export type Run = {
  /** Unique run id, stable through the run's lifetime — a planned run keeps it as jobs join or leave. */
  id: string;
  /** Lifecycle state (see {@link RunStatus}). */
  status: RunStatus;
  /** The file every job of the run reads — the card's label. */
  source: FileDescriptor;
  /** The jobs executed together, in list order. */
  jobIds: readonly string[];
  /** The full ffmpeg command line — previewed while planned, what ran afterwards; absent when the run can't be planned. */
  command?: string;
  /** Progress while `running`; omitted = not started, or indeterminate. */
  progress?: RunProgress;
  /** Wall-clock timestamp in milliseconds when the current attempt started. */
  startedAt?: number;
  /** Why it failed, when `failed`. */
  error?: RunError;
  /** The bounded tail of ffmpeg's log, once the run started. */
  log?: string;
  /** How long the run took, once finished. */
  elapsed?: Seconds;
};

/**
 * Job types that CHANGE a source file's structure. On the same source they
 * compile into ONE remux output (roadmap 5.4), and while pending they
 * double as the workspace's staged stream changes.
 */
export const STRUCTURAL_JOB_TYPES = [
  'add-stream',
  'remove-stream',
  'reorder-streams',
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

/**
 * The jobs of a run that MUST run together with `job` — the merge rule 1
 * of roadmap 5.12: jobs sharing an OUTPUT (the source's one edited copy)
 * always share a run, since two processes would each write their own copy.
 * "Run only this" on a job runs exactly this group; the rest of the run
 * stays planned.
 *
 * @param job - The job to run alone.
 * @param members - Every job of its run.
 * @returns The members sharing `job`'s output, `job` included, in `members` order.
 */
export function runOnlyGroup(
  job: Job,
  members: readonly Job[]
): readonly Job[] {
  return members.filter(
    (member) => member.input.outputPath === job.input.outputPath
  );
}

/**
 * Whether "Run only this" means anything for `job`: its run has outputs
 * beyond the job's own, so running the job's group alone differs from
 * running the whole run.
 *
 * @param job - The job in question.
 * @param members - Every job of its run.
 * @returns `true` when the run holds a job with another output.
 */
export function canRunOnly(job: Job, members: readonly Job[]): boolean {
  return runOnlyGroup(job, members).length < members.length;
}

/** Every {@link JobType}, for runtime checks. */
export const JOB_TYPES = [
  'extract-stream',
  'add-stream',
  'remove-stream',
  'reorder-streams',
] as const satisfies readonly JobType[];

/**
 * Whether an untrusted value names a job type.
 *
 * @param value - The candidate (an IPC argument).
 * @returns `true` when `value` is a {@link JobType}.
 */
export const isJobType = isOneOf(JOB_TYPES);

/** Validates a generated subtitle snapshot crossing IPC. */
export function isSubtitleSnapshot(
  value: unknown,
  allowEmpty = false
): value is readonly SubtitleCue[] {
  return subtitleSnapshotError(value, allowEmpty) === undefined;
}

/** Describe the first invalid cue without exposing subtitle text in IPC errors. */
export function subtitleSnapshotError(
  value: unknown,
  allowEmpty = false
): string | undefined {
  if (!Array.isArray(value)) return 'expected a cue list';
  if (!allowEmpty && !value.length) return 'empty cue list';
  for (let i = 0; i < value.length; i++) {
    const cue: unknown = value[i];
    if (typeof cue !== 'object' || cue === null)
      return 'cue ' + (i + 1) + ' must be an object';
    const { start, end, text } = cue as Record<string, unknown>;
    if (typeof start !== 'number' || !Number.isSafeInteger(start) || start < 0)
      return 'cue ' + (i + 1) + ' has an invalid start time';
    if (typeof end !== 'number' || !Number.isSafeInteger(end))
      return 'cue ' + (i + 1) + ' has an invalid end time';
    if (end < start) return 'cue ' + (i + 1) + ' ends before it starts';
    if (typeof text !== 'string')
      return 'cue ' + (i + 1) + ' must have string text';
  }
  return undefined;
}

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
      return (
        isStreamDescriptor(candidate.stream) &&
        (candidate.cues === undefined ||
          (candidate.stream.type === 'subtitle' &&
            isSubtitleSnapshot(candidate.cues)))
      );
    case 'reorder-streams': {
      const {
        addedStreamPlacements,
        defaultStreams,
        streamOrder,
        streamTitles,
        streamMetadata,
      } = candidate;
      return (
        Array.isArray(streamOrder) &&
        streamOrder.length >=
          (streamTitles === undefined &&
          addedStreamPlacements === undefined &&
          streamMetadata === undefined
            ? 2
            : 1) &&
        streamOrder.length === candidate.source.streamCount &&
        new Set(streamOrder).size === streamOrder.length &&
        streamOrder.every(
          (index: unknown) =>
            typeof index === 'number' &&
            Number.isSafeInteger(index) &&
            index >= 0
        ) &&
        Array.isArray(defaultStreams) &&
        defaultStreams.every((index: unknown) => streamOrder.includes(index)) &&
        (streamMetadata === undefined ||
          (Array.isArray(streamMetadata) &&
            streamMetadata.length > 0 &&
            Array.from(streamMetadata).every((edit: unknown) =>
              isStreamMetadataEdit(edit, streamOrder)
            ) &&
            new Set(streamMetadata.map(({ target }) => target)).size ===
              streamMetadata.length)) &&
        (streamTitles === undefined ||
          (Array.isArray(streamTitles) &&
            streamTitles.length > 0 &&
            Array.from(streamTitles).every(
              (entry: unknown) =>
                Array.isArray(entry) &&
                entry.length === 2 &&
                streamOrder.includes(entry[0]) &&
                typeof entry[1] === 'string' &&
                (entry[1] === '' || entry[1].trim().length > 0) &&
                !entry[1].includes('\0')
            ))) &&
        (addedStreamPlacements === undefined ||
          (Array.isArray(addedStreamPlacements) &&
            addedStreamPlacements.length > 0 &&
            Array.from(addedStreamPlacements).every((placement: unknown) =>
              isAddedStreamPlacement(placement, streamOrder)
            ) &&
            new Set(addedStreamPlacements.map(({ jobId }) => jobId)).size ===
              addedStreamPlacements.length))
      );
    }
    case 'remove-stream':
      return isStreamDescriptor(candidate.stream);
    case 'add-stream':
      return (
        isFileDescriptor(candidate.file) &&
        (candidate.subtitleEncoding === undefined ||
          isSubtitleEncoding(candidate.subtitleEncoding)) &&
        (candidate.replacesStream === undefined ||
          (typeof candidate.replacesStream === 'number' &&
            Number.isInteger(candidate.replacesStream) &&
            candidate.replacesStream >= 0 &&
            candidate.source.remuxStreams?.some(
              (stream) =>
                stream.index === candidate.replacesStream &&
                stream.type === 'subtitle'
            ) === true &&
            candidate.editedCues !== undefined)) &&
        (candidate.editedCues === undefined ||
          (candidate.cues === undefined &&
            candidate.file.container === 'srt' &&
            isSubtitleSnapshot(candidate.editedCues, true))) &&
        (candidate.subtitleTitle === undefined ||
          (candidate.cues !== undefined &&
            typeof candidate.subtitleTitle === 'string' &&
            candidate.subtitleTitle.trim().length > 0 &&
            !candidate.subtitleTitle.includes('\0'))) &&
        (candidate.cues === undefined ||
          (candidate.file.container === 'srt' &&
            isSubtitleSnapshot(candidate.cues)))
      );
  }
}
/** Metadata override for an embedded index or an add-stream job ID. */
export type StreamMetadataEdit = {
  target: number | string;
  flagChanges?: FlagChanges;
  language?: string;
  title?: string;
};

function isStreamMetadataEdit(
  value: unknown,
  streamOrder: readonly number[]
): value is StreamMetadataEdit {
  if (!value || typeof value !== 'object') return false;
  const { target, language, title, flagChanges } = value as Record<
    string,
    unknown
  >;
  return (
    (typeof target === 'number'
      ? streamOrder.includes(target)
      : typeof target === 'string' && target.length > 0) &&
    (language !== undefined ||
      title !== undefined ||
      flagChanges !== undefined) &&
    (flagChanges === undefined ||
      (typeof flagChanges === 'object' &&
        flagChanges !== null &&
        !Array.isArray(flagChanges) &&
        Object.keys(flagChanges).length > 0 &&
        Object.entries(flagChanges).every(
          ([flag, enabled]) =>
            typeof enabled === 'boolean' &&
            Object.values(EDITABLE_FLAGS)
              .flat()
              .some((name) => name === flag)
        ))) &&
    (language === undefined ||
      (typeof language === 'string' && /^(?:[a-z]{3})?$/.test(language))) &&
    (title === undefined ||
      (typeof title === 'string' && !title.includes('\0')))
  );
}

/** Places an added stream immediately before an embedded stream, or at the end. */
export type AddedStreamPlacement = {
  jobId: string;
  beforeIndex: number | null;
  title?: string;
};

function isAddedStreamPlacement(
  value: unknown,
  streamOrder: readonly number[]
): value is AddedStreamPlacement {
  if (!value || typeof value !== 'object') return false;
  const { jobId, beforeIndex, title } = value as Record<string, unknown>;
  return (
    typeof jobId === 'string' &&
    jobId.length > 0 &&
    (beforeIndex === null ||
      (typeof beforeIndex === 'number' && streamOrder.includes(beforeIndex))) &&
    (title === undefined ||
      (typeof title === 'string' &&
        (title === '' || title.trim().length > 0) &&
        !title.includes('\0')))
  );
}

/** Applies the saved order to live streams and appends streams without a live placement. */
export function orderStreamReferences(
  embeddedIndices: readonly number[],
  additionIds: readonly string[],
  placements: readonly AddedStreamPlacement[],
  savedOrder?: readonly number[]
): (number | string)[] {
  const liveEmbedded = new Set(embeddedIndices);
  const remainingEmbedded = new Set(liveEmbedded);
  const orderedEmbedded = savedOrder
    ? [
        ...savedOrder.filter((index) => remainingEmbedded.delete(index)),
        ...remainingEmbedded,
      ]
    : embeddedIndices;
  const remaining = new Set(additionIds);
  const before = new Map<number | null, string[]>();
  for (const { jobId, beforeIndex } of placements) {
    if (beforeIndex !== null && !liveEmbedded.has(beforeIndex)) continue;
    if (!remaining.delete(jobId)) continue;
    const group = before.get(beforeIndex);
    if (group) group.push(jobId);
    else before.set(beforeIndex, [jobId]);
  }
  return [
    ...orderedEmbedded.flatMap((index) => [
      ...(before.get(index) ?? []),
      index,
    ]),
    ...(before.get(null) ?? []),
    ...remaining,
  ];
}
