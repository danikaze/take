import type { JobSpecs, JobType } from '@shared/jobs';
import type { FileDescriptor, StreamDescriptor } from '@shared/media';
import {
  fileExtension,
  fileStem,
  siblingFilePath,
} from '@shared/utils/file-path';

/**
 * Default output paths of new jobs (roadmap 5.5): always a NEW file next to
 * the source — never the source itself (product principle "Never overwrite
 * the source"). Extract/export jobs get the OS save dialog later; until
 * then, and for structural runs always, the derived name is the default.
 */

/** Extension of the file an extracted stream is written to. */
function extractExtension(stream: StreamDescriptor): string {
  switch (stream.type) {
    case 'video':
      return 'mkv';
    case 'audio':
      return 'mka';
    case 'subtitle':
      return 'srt';
    case 'attachment':
      return fileExtension(stream.fileName ?? '') || 'bin';
  }
}

/** Whether a Matroska copy is needed to store generated SRT cues as timed. */
export function needsMatroskaForSubtitleSnapshot(
  source: FileDescriptor
): boolean {
  return ['mp4', 'm4v', 'mov', 'webm'].includes(
    fileExtension(source.name).toLowerCase()
  );
}

/**
 * Output of a source's structural run — `<stem>.edited.<ext>` beside the
 * source. ONE per source: every structural job on it shares this path.
 *
 * @param source - The file being edited.
 * @returns The edited copy's path.
 */
export function editedOutputPath(
  source: FileDescriptor,
  withSubtitleSnapshot = false
): string {
  const extension =
    withSubtitleSnapshot && needsMatroskaForSubtitleSnapshot(source)
      ? 'mkv'
      : fileExtension(source.name);
  const name = `${fileStem(source.name)}.edited.${extension}`;
  return siblingFilePath(source.path, name);
}

/**
 * Output of an extract-stream job — `<stem>.<language|type>.<ext>` beside
 * the source (`sample.mkv` + English srt → `sample.eng.srt`). A stream with
 * no language falls back to `<type><index>` (`audio2`) instead of the bare
 * type, so two untagged streams of the same type never collide on one path.
 *
 * @param source - The file the stream comes from.
 * @param stream - The stream being extracted.
 * @returns The extracted file's path.
 */
export function extractOutputPath(
  source: FileDescriptor,
  stream: StreamDescriptor
): string {
  const label = stream.language ?? `${stream.type}${stream.index}`;
  const name = `${fileStem(source.name)}.${label}.${extractExtension(stream)}`;
  return siblingFilePath(source.path, name);
}

/** One default-output deriver per job type. */
const OUTPUT_PATH_DERIVERS: {
  readonly [T in JobType]: (spec: JobSpecs[T]) => string;
} = {
  'extract-stream': (spec) =>
    spec.cues && spec.stream.language === 'mul'
      ? siblingFilePath(
          spec.source.path,
          `${fileStem(spec.source.name)}.merged.srt`
        )
      : extractOutputPath(spec.source, spec.stream),
  'add-stream': (spec) =>
    editedOutputPath(spec.source, spec.cues !== undefined),
  'reorder-streams': (spec) => editedOutputPath(spec.source),
  'remove-stream': (spec) => editedOutputPath(spec.source),
};

/**
 * The default output path for a job about to be created.
 *
 * @typeParam T - The job type.
 * @param type - The job type.
 * @param spec - What the job operates on.
 * @returns The derived output path (see the module doc).
 */
export function defaultOutputPath<T extends JobType>(
  type: T,
  spec: JobSpecs[T]
): string {
  const derive = OUTPUT_PATH_DERIVERS[type] as (spec: JobSpecs[T]) => string;
  return derive(spec);
}
