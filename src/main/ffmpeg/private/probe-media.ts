import type { BinaryPaths } from '@shared/api';
import type { MediaInfo } from '@shared/media';
import type { Milliseconds } from '@shared/types';

import { isFfmpegError } from './ffmpeg-error';
import { parseProbeOutput } from './parse-probe';
import { spawnBinary } from './spawn-binary';

/**
 * Why {@link probeMedia} could not describe a file: the ffprobe binary is
 * gone or not runnable (`binary-missing`, `not-executable`), ffprobe
 * rejected the file or printed nothing parsable (`failed` — corrupt, not
 * media, or vanished; the message carries its stderr tail), or it never
 * answered (`timeout`). A cancellation is NOT a failure kind: it rethrows.
 */
export type ProbeMediaErrorKind =
  'binary-missing' | 'not-executable' | 'failed' | 'timeout';

/** An expected {@link probeMedia} failure, as data. */
export type ProbeMediaError = {
  /** The classified cause. */
  kind: ProbeMediaErrorKind;
  /** The detail (the runner's message, ffprobe's stderr tail), for logs. */
  message: string;
};

/** Result of {@link probeMedia}. */
export type ProbeMediaResult =
  | {
      /** Discriminant. */
      ok: true;
      /** The file and its streams. */
      value: MediaInfo;
    }
  | {
      /** Discriminant. */
      ok: false;
      /** Why the file could not be probed. */
      error: ProbeMediaError;
    };

/** Options of {@link probeMedia}. */
export type ProbeMediaOptions = {
  /** Aborting kills ffprobe and rethrows the runner's `cancelled` error. */
  signal?: AbortSignal;
};

/**
 * Time budget of a media probe. ffprobe reads headers only and answers in
 * well under a second; a malformed file that sends it scanning, or a stale
 * network mount, must not spin the Streams panel forever.
 */
export const PROBE_MEDIA_TIMEOUT: Milliseconds = 30_000;

/**
 * Describes a media file with ffprobe (roadmap 5.6): `-show_format
 * -show_streams` as JSON, mapped by `parseProbeOutput` onto the app's
 * {@link MediaInfo}. Stateless — the ffprobe path arrives as a parameter —
 * and expected failures come back as data; only an abort (the caller closed
 * or replaced the file) throws, as the runner's `cancelled` error.
 *
 * @param binaries - The resolved ffprobe path.
 * @param path - Absolute path of the file to describe.
 * @param options - Cancellation.
 * @returns The description, or the classified failure.
 * @example
 * ```ts
 * const result = await probeMedia({ ffprobe }, '/media/sample.mkv', { signal });
 * if (result.ok) console.log(result.value.streams.length);
 * ```
 */
export async function probeMedia(
  binaries: Pick<BinaryPaths, 'ffprobe'>,
  path: string,
  { signal }: ProbeMediaOptions = {}
): Promise<ProbeMediaResult> {
  const stdout: string[] = [];
  try {
    await spawnBinary(
      binaries.ffprobe,
      [
        '-v',
        'error',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        '-i',
        path,
      ],
      {
        signal,
        timeout: PROBE_MEDIA_TIMEOUT,
        onStdout: (line) => {
          stdout.push(line);
        },
      }
    );
  } catch (error) {
    if (!isFfmpegError(error) || error.kind === 'cancelled') {
      throw error;
    }
    switch (error.kind) {
      case 'binary-missing':
        return {
          ok: false,
          error: { kind: 'binary-missing', message: error.message },
        };
      case 'spawn':
        return {
          ok: false,
          error: { kind: 'not-executable', message: error.message },
        };
      case 'timeout':
        return {
          ok: false,
          error: { kind: 'timeout', message: error.message },
        };
      case 'exit':
        return {
          ok: false,
          error: {
            kind: 'failed',
            message:
              error.stderrTail === ''
                ? error.message
                : `${error.message}: ${error.stderrTail}`,
          },
        };
      default:
        return error.kind satisfies never;
    }
  }

  let output: unknown;
  try {
    output = JSON.parse(stdout.join('\n'));
  } catch {
    output = undefined;
  }
  const value =
    output === undefined ? undefined : parseProbeOutput(output, path);
  if (!value) {
    return {
      ok: false,
      error: {
        kind: 'failed',
        message: `${binaries.ffprobe} printed no parsable stream listing for ${path}`,
      },
    };
  }
  return { ok: true, value };
}
