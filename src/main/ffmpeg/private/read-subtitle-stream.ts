import { mkdtemp, readFile, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { log } from '@main/logs';
import type { BinaryPaths } from '@shared/api';
import type { SubtitleCue } from '@shared/media';
import type { Milliseconds } from '@shared/types';

import { isFfmpegError } from './ffmpeg-error';
import { parseSrt } from './parse-srt';
import { classifyQueryFailure } from './query-error';
import type { QueryError } from './query-error';
import { spawnBinary } from './spawn-binary';

/** Result of {@link readSubtitleStream}. */
export type ReadSubtitlesResult<Cues = SubtitleCue[]> =
  | {
      /** Discriminant. */
      ok: true;
      /** The parsed cues, in file order within each track. */
      value: Cues;
    }
  | {
      /** Discriminant. */
      ok: false;
      /** Why the stream could not be read. */
      error: QueryError;
    };

/** Options of {@link readSubtitleStream}. */
export type ReadSubtitleStreamOptions = {
  /** Aborting kills ffmpeg and rethrows the runner's `cancelled` error. */
  signal?: AbortSignal;
};

/**
 * Time budget of a subtitle read. ffmpeg demuxes the WHOLE container to
 * collect one stream's packets, so a long file on a slow disk takes a
 * while; the file's own controller cancels a read that no longer matters,
 * and this only catches a run that never ends.
 */
export const READ_SUBTITLES_TIMEOUT: Milliseconds = 10 * 60_000;

/**
 * Reads one TEXT subtitle stream as cues (roadmap 5.6): `ffmpeg -map 0:N
 * -f srt pipe:1` converts whatever text codec the stream has (`subrip`,
 * `ass`, `mov_text`, …) into SRT on stdout, parsed by `parseSrt`. Cue text
 * keeps the inline tags the conversion emits (`<i>`, `<b>`, …). A bitmap
 * stream makes ffmpeg exit non-zero — callers gate on `subtitleCodecKind`
 * and never ask. Stateless; expected failures are data; an abort rethrows.
 *
 * @param binaries - The resolved ffmpeg path.
 * @param path - Absolute path of the media file.
 * @param streamIndex - The stream's container index.
 * @param options - Cancellation.
 * @returns The cues, or the classified failure.
 * @example
 * ```ts
 * const result = await readSubtitleStream({ ffmpeg }, '/media/sample.mkv', 3, { signal });
 * if (result.ok) console.log(result.value.length, 'cues');
 * ```
 */
export async function readSubtitleStream(
  binaries: Pick<BinaryPaths, 'ffmpeg'>,
  path: string,
  streamIndex: number,
  options: ReadSubtitleStreamOptions = {}
): Promise<ReadSubtitlesResult> {
  const result = await readSubtitleData(binaries, path, streamIndex, options);
  return result.ok
    ? { ok: true, value: parseSrt(result.value.toString('utf8')) }
    : result;
}

/** Keep cue bytes intact until the requested source charset is applied. */
export async function readSubtitleData(
  binaries: Pick<BinaryPaths, 'ffmpeg'>,
  path: string,
  streamIndex: number,
  {
    signal,
    utf16,
    strict,
  }: ReadSubtitleStreamOptions & {
    utf16?: 'utf-16le' | 'utf-16be';
    strict?: boolean;
  } = {}
): Promise<ReadSubtitlesResult<Buffer>> {
  const stdout: Buffer[] = [];
  try {
    await spawnBinary(
      binaries.ffmpeg,
      [
        '-v',
        'error',
        ...(strict ? ['-xerror'] : []),
        // UTF-16 must be decoded before FFmpeg inserts ASCII timing lines.
        ...(utf16
          ? [`-sub_charenc:${streamIndex}`, utf16]
          : [`-sub_charenc_mode:${streamIndex}`, 'ignore']),
        '-i',
        path,
        '-map',
        `0:${streamIndex}`,
        '-f',
        'srt',
        'pipe:1',
      ],
      {
        signal,
        timeout: READ_SUBTITLES_TIMEOUT,
        onStdoutData: (chunk) => {
          stdout.push(chunk);
        },
      }
    );
  } catch (error) {
    if (!isFfmpegError(error) || error.kind === 'cancelled') {
      throw error;
    }
    return { ok: false, error: classifyQueryFailure(error) };
  }
  return { ok: true, value: Buffer.concat(stdout) };
}

/**
 * Reads multiple text streams in one demux pass. Each output has its own SRT
 * file so tracks remain separate and the same parser handles every output.
 *
 * @param binaries - The resolved FFmpeg path.
 * @param path - Absolute path of the media file.
 * @param streamIndexes - The requested container stream indexes, in output order.
 * @param options - Cancellation.
 * @returns Cue arrays in the same order as the requested streams.
 */
export async function readSubtitleTracks(
  binaries: Pick<BinaryPaths, 'ffmpeg'>,
  path: string,
  streamIndexes: readonly number[],
  { signal }: ReadSubtitleStreamOptions = {}
): Promise<ReadSubtitlesResult<SubtitleCue[][]>> {
  if (streamIndexes.length === 0) return { ok: true, value: [] };
  if (streamIndexes.length === 1) {
    const result = await readSubtitleStream(binaries, path, streamIndexes[0]!, {
      signal,
    });
    return result.ok ? { ok: true, value: [result.value] } : result;
  }

  let directory: string | undefined;
  const outputs: string[] = [];
  try {
    directory = await mkdtemp(join(tmpdir(), 'take-subtitle-tracks-'));
    const args = [
      '-v',
      'error',
      '-n',
      '-sub_charenc_mode:s',
      'ignore',
      '-i',
      path,
    ];
    for (const index of streamIndexes) {
      const output = join(directory, `track-${index}.srt`);
      outputs.push(output);
      args.push('-map', `0:${index}`, '-c:s', 'srt', '-f', 'srt', output);
    }
    await spawnBinary(binaries.ffmpeg, args, {
      signal,
      timeout: READ_SUBTITLES_TIMEOUT,
    });
    const value: SubtitleCue[][] = [];
    for (const output of outputs) {
      value.push(
        parseSrt(await readFile(output, { encoding: 'utf8', signal }))
      );
    }
    return { ok: true, value };
  } catch (error) {
    if (
      signal?.aborted ||
      (isFfmpegError(error) && error.kind === 'cancelled')
    ) {
      throw error;
    }
    return {
      ok: false,
      error: isFfmpegError(error)
        ? classifyQueryFailure(error)
        : {
            kind: 'failed',
            message: error instanceof Error ? error.message : String(error),
          },
    };
  } finally {
    if (directory) {
      try {
        await Promise.all(outputs.map((output) => rm(output, { force: true })));
        await rmdir(directory);
      } catch (error) {
        log.warn(`Could not clean up subtitle scan in ${directory}:`, error);
      }
    }
  }
}
