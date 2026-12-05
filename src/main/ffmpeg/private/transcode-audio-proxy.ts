import { rm } from 'node:fs/promises';

import { log } from '@main/logs';
import type { BinaryPaths } from '@shared/api';
import type { Waveform, WaveformChannels } from '@shared/media';
import type { Milliseconds } from '@shared/types';

import { isFfmpegError } from './ffmpeg-error';
import { createProgressParser } from './parse-progress';
import { classifyQueryFailure } from './query-error';
import type { QueryError } from './query-error';
import {
  createPeakFolder,
  WAVEFORM_PEAKS_PER_SECOND,
  WAVEFORM_SAMPLE_RATE,
} from './read-waveform';
import { spawnBinary } from './spawn-binary';

/** One way to write an audio proxy: the encoder, its container, how it's served. */
export type AudioProxyFormat = {
  /** The ffmpeg encoder (`-c:a`). */
  encoder: string;
  /** The encoder's (and muxer's) options, placed after `-c:a <encoder>`. */
  options: readonly string[];
  /** The muxer (`-f`). */
  muxer: string;
  /** The output file's extension, without the dot. */
  extension: string;
  /** The MIME type the proxy is served with. */
  mimeType: string;
};

/**
 * The formats an audio proxy is written in, in order of preference — the
 * next one is tried only when ffmpeg lacks the previous one's encoder. Both
 * are stereo (`-ac 2` downmixes a 5.1 track) and both play in Chromium.
 * Measured on a two-hour 5.1 AC-3 track: Opus at its fastest complexity
 * converts it in about 25 s (110 MB), mostly reading the file; ffmpeg's
 * native AAC — in EVERY build, unlike libopus — takes roughly twice as
 * long, `-aac_coder fast` included (the default coder is twice slower
 * again). `+faststart` moves the MP4 index to the front, so playback can
 * start without fetching the file's end first.
 */
export const AUDIO_PROXY_FORMATS: readonly AudioProxyFormat[] = [
  {
    encoder: 'libopus',
    options: ['-compression_level', '0', '-b:a', '128k'],
    muxer: 'webm',
    extension: 'webm',
    mimeType: 'audio/webm',
  },
  {
    encoder: 'aac',
    options: ['-aac_coder', 'fast', '-b:a', '160k', '-movflags', '+faststart'],
    muxer: 'mp4',
    extension: 'm4a',
    mimeType: 'audio/mp4',
  },
];

/**
 * Time budget of a proxy conversion: it reads the WHOLE file — seconds per
 * gigabyte from a fast disk, minutes for a large remux on a slow one. The
 * open file's controller is the real cancel.
 */
export const TRANSCODE_AUDIO_PROXY_TIMEOUT: Milliseconds = 30 * 60_000;

/** What ffmpeg prints when it was built without the encoder asked for. */
const MISSING_ENCODER = /Unknown encoder|Encoder not found/;

/** Options of {@link transcodeAudioProxy}. */
export type TranscodeAudioProxyOptions = {
  /** Aborting kills ffmpeg, deletes the partial output and rethrows the runner's `cancelled` error. */
  signal?: AbortSignal;
  /** Called with the media time converted so far, about twice a second. */
  onProgress?: (outTime: Milliseconds) => void;
  /** Optionally fold waveform peaks from this same decode. */
  waveform?: {
    /** Channels in the waveform, independent of the stereo proxy. */
    channels: WaveformChannels;
    /** Reports completed buckets using the same offsets as a standalone read. */
    onPeaks?: (peaks: Uint8Array, firstBucket: number) => void;
  };
};

/** A written audio proxy (see {@link transcodeAudioProxy}). */
export type AudioProxyFile = {
  /** Absolute path of the proxy: the output stem plus the format's extension. */
  path: string;
  /** The format it was written in. */
  format: AudioProxyFormat;
  /** Peaks produced from the same source decode, when requested. */
  waveform?: Waveform;
};

/** Result of {@link transcodeAudioProxy}. */
export type TranscodeAudioProxyResult =
  | {
      /** Discriminant. */
      ok: true;
      /** The proxy written. */
      value: AudioProxyFile;
    }
  | {
      /** Discriminant. */
      ok: false;
      /** Why the track could not be converted. */
      error: QueryError;
    };

/**
 * The arguments of one proxy conversion: one audio stream, downmixed to
 * stereo and encoded in `format`, written to `output` — overwriting, since
 * the output is always a fresh name in the app's own temporary folder.
 * A shared decode reserves stdout for PCM and sends progress to stderr.
 * Pure; exported for its unit tests.
 *
 * @param path - Absolute path of the media file.
 * @param streamIndex - The audio stream's container index.
 * @param format - How to encode it.
 * @param output - Absolute path of the proxy to write.
 * @param waveformChannels - Channel count for the optional PCM output.
 * @returns ffmpeg's arguments.
 */
export function audioProxyArgs(
  path: string,
  streamIndex: number,
  format: AudioProxyFormat,
  output: string,
  waveformChannels?: WaveformChannels
): string[] {
  return [
    '-hide_banner',
    '-nostats',
    '-v',
    'error',
    '-progress',
    waveformChannels ? 'pipe:2' : 'pipe:1',
    '-y',
    '-i',
    path,
    ...(waveformChannels
      ? ['-filter_complex', `[0:${streamIndex}]asplit[proxy][peaks]`]
      : []),
    '-map',
    waveformChannels ? '[proxy]' : `0:${streamIndex}`,
    '-ac',
    '2',
    '-c:a',
    format.encoder,
    ...format.options,
    '-f',
    format.muxer,
    output,
    ...(waveformChannels
      ? [
          '-map',
          '[peaks]',
          '-ac',
          String(waveformChannels),
          '-ar',
          String(WAVEFORM_SAMPLE_RATE),
          '-f',
          's16le',
          'pipe:1',
        ]
      : []),
  ];
}

/**
 * Converts one audio stream into an AUDIO PROXY the Preview can play — for
 * a codec Chromium can't decode (`isPreviewPlayableAudio`): ffmpeg reads
 * the whole file and writes the stream, stereo, in the first
 * {@link AUDIO_PROXY_FORMATS} entry its build has the encoder for. A failed
 * or cancelled conversion deletes what it wrote. Stateless; expected
 * failures are data; an abort rethrows.
 *
 * @param binaries - The resolved ffmpeg path.
 * @param path - Absolute path of the media file.
 * @param streamIndex - The audio stream's container index.
 * @param outputStem - Absolute path of the proxy WITHOUT its extension (the
 *   format adds it).
 * @param options - Cancellation and progress.
 * @returns The proxy written, or the classified failure.
 * @example
 * ```ts
 * const result = await transcodeAudioProxy({ ffmpeg }, '/media/film.mkv', 1, '/tmp/proxies/a1b2');
 * if (result.ok) console.log(result.value.path); // /tmp/proxies/a1b2.webm
 * ```
 */
export async function transcodeAudioProxy(
  binaries: Pick<BinaryPaths, 'ffmpeg'>,
  path: string,
  streamIndex: number,
  outputStem: string,
  { signal, onProgress, waveform }: TranscodeAudioProxyOptions = {}
): Promise<TranscodeAudioProxyResult> {
  const missing: string[] = [];
  for (const format of AUDIO_PROXY_FORMATS) {
    const output = `${outputStem}.${format.extension}`;
    const parser = createProgressParser();
    const reportProgress = (line: string): void => {
      const outTime = parser.push(line)?.outTime;
      if (outTime !== undefined) onProgress?.(outTime);
    };
    const folder =
      waveform &&
      createPeakFolder(
        waveform.channels,
        WAVEFORM_SAMPLE_RATE / WAVEFORM_PEAKS_PER_SECOND
      );
    let firstBucket = 0;
    try {
      await spawnBinary(
        binaries.ffmpeg,
        audioProxyArgs(path, streamIndex, format, output, waveform?.channels),
        {
          signal,
          timeout: TRANSCODE_AUDIO_PROXY_TIMEOUT,
          onStdout: waveform ? undefined : reportProgress,
          onStderr: waveform ? reportProgress : undefined,
          onStdoutData:
            waveform && folder
              ? (chunk) => {
                  const peaks = folder.push(chunk);
                  if (peaks.length === 0) return;
                  waveform.onPeaks?.(peaks, firstBucket);
                  firstBucket += peaks.length / waveform.channels;
                }
              : undefined,
        }
      );
      return {
        ok: true,
        value: {
          path: output,
          format,
          ...(waveform &&
            folder && {
              waveform: {
                channels: waveform.channels,
                peaksPerSecond: WAVEFORM_PEAKS_PER_SECOND,
                peaks: folder.finish(),
              },
            }),
        },
      };
    } catch (error) {
      await rm(output, { force: true }).catch((rmError: unknown) => {
        log.warn(
          `Could not delete the partial audio proxy ${output}:`,
          rmError
        );
      });
      if (!isFfmpegError(error) || error.kind === 'cancelled') {
        throw error;
      }
      if (error.kind !== 'exit') {
        return { ok: false, error: classifyQueryFailure(error) };
      }
      if (!MISSING_ENCODER.test(error.stderrTail)) {
        if (waveform) {
          log.warn(
            'Could not build the audio proxy and waveform together. Retrying the proxy:',
            error
          );
          return transcodeAudioProxy(binaries, path, streamIndex, outputStem, {
            signal,
            onProgress,
          });
        }
        return { ok: false, error: classifyQueryFailure(error) };
      }
      missing.push(format.encoder);
      log.info(
        `${binaries.ffmpeg} has no ${format.encoder} encoder for the audio proxy; trying the next format`
      );
    }
  }
  return {
    ok: false,
    error: {
      kind: 'failed',
      message: `${binaries.ffmpeg} has none of the audio proxy encoders (${missing.join(', ')})`,
    },
  };
}
