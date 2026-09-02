import type {
  AddStreamJob,
  ExtractStreamJob,
  RemoveStreamJob,
} from '@renderer/shared/jobs';
import type {
  FileDescriptor,
  StreamDescriptor,
  SubtitleStreamDescriptor,
} from '@renderer/shared/media';

/**
 * Builders for the pending jobs the workspace stages (roadmap step 3 mock):
 * they fill in ids, output names, and plausible ffmpeg commands. The real
 * jobs API (step 5) replaces these with main-process job creation.
 */

/** The file name without its last extension (`sample.mkv` → `sample`). */
function fileStem(name: string): string {
  return name.replace(/\.[^.]+$/, '');
}

/** The file name's last extension (`sample.mkv` → `mkv`; `''` if none). */
function fileExtension(name: string): string {
  return /\.([^.]+)$/.exec(name)?.[1] ?? '';
}

/** A unique job id. */
function newJobId(): string {
  return `job-${crypto.randomUUID()}`;
}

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

/**
 * Output name of the remux the staged structural changes compile into —
 * always a NEW file next to the source (product principle: never overwrite).
 */
function editedOutputName(source: FileDescriptor): string {
  return `${fileStem(source.name)}.edited.${fileExtension(source.name)}`;
}

/**
 * Builds a pending extract-stream job for one of `source`'s streams.
 *
 * @param source - The loaded file the stream is extracted from.
 * @param stream - The stream to extract.
 * @returns The pending job, ready to enqueue.
 */
export function makeExtractStreamJob(
  source: FileDescriptor,
  stream: StreamDescriptor
): ExtractStreamJob {
  const label = stream.language ?? stream.type;
  const outputName = `${fileStem(source.name)}.${label}.${extractExtension(stream)}`;
  const codecArgs = stream.type === 'subtitle' ? '-c:s srt' : '-c copy';
  return {
    id: newJobId(),
    type: 'extract-stream',
    status: 'pending',
    source,
    stream,
    outputName,
    command: `ffmpeg -i ${source.name} -map 0:${stream.index} ${codecArgs} ${outputName}`,
  };
}

/**
 * Builds a pending add-stream job: remux `source` with `file` appended as a
 * new stream. While pending, the job doubles as the staged "added" row in
 * the Streams panel (see {@link stagedStreamFromFile}).
 *
 * @param source - The loaded file receiving the new stream.
 * @param file - The external file to add (subtitle or audio).
 * @returns The pending job, ready to enqueue.
 */
export function makeAddStreamJob(
  source: FileDescriptor,
  file: FileDescriptor
): AddStreamJob {
  const outputName = editedOutputName(source);
  return {
    id: newJobId(),
    type: 'add-stream',
    status: 'pending',
    source,
    file,
    outputName,
    command: `ffmpeg -i ${source.name} -i ${file.name} -map 0 -map 1:0 -c copy ${outputName}`,
  };
}

/**
 * Builds a pending remove-stream job: remux `source` without `stream`. While
 * pending, the job doubles as the staged "removed" mark on that stream's row.
 *
 * @param source - The loaded file the stream is removed from.
 * @param stream - The stream to drop.
 * @returns The pending job, ready to enqueue.
 */
export function makeRemoveStreamJob(
  source: FileDescriptor,
  stream: StreamDescriptor
): RemoveStreamJob {
  const outputName = editedOutputName(source);
  return {
    id: newJobId(),
    type: 'remove-stream',
    status: 'pending',
    source,
    stream,
    outputName,
    command: `ffmpeg -i ${source.name} -map 0 -map -0:${stream.index} -c copy ${outputName}`,
  };
}

/**
 * Synthesizes the stream a staged add-stream job WOULD create, so the
 * Streams panel can show it as a staged "added" row. A mock guess from the
 * file name (`sample.forced.eng.srt` → forced English srt subtitle); real
 * probing of the added file arrives with the jobs API (step 5).
 *
 * @param file - The external file being added.
 * @param index - The container index the new stream would get.
 * @returns The stream descriptor for the staged row.
 */
export function stagedStreamFromFile(
  file: FileDescriptor,
  index: number
): SubtitleStreamDescriptor {
  const segments = file.name.split('.');
  const language = segments
    .slice(1, -1)
    .find((segment) => /^[a-z]{2,3}$/.test(segment) && segment !== 'forced');
  return {
    index,
    type: 'subtitle',
    codec: fileExtension(file.name) || 'srt',
    language,
    title: file.name,
    flags: segments.includes('forced') ? ['forced'] : undefined,
  };
}
