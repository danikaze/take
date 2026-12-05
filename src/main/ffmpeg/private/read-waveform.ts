import type { BinaryPaths } from '@shared/api';
import type { Waveform, WaveformChannels } from '@shared/media';
import type { Milliseconds } from '@shared/types';

import { isFfmpegError } from './ffmpeg-error';
import { classifyQueryFailure } from './query-error';
import type { QueryError } from './query-error';
import { spawnBinary } from './spawn-binary';

/**
 * Sample rate the audio is decoded at. Peaks only need the envelope, and
 * 8 kHz keeps two hours of stereo PCM at about 230 MB through the pipe —
 * folded as it arrives, never buffered.
 */
export const WAVEFORM_SAMPLE_RATE = 8000;

/** Buckets per second of media: a bucket is 10 ms, 80 samples at {@link WAVEFORM_SAMPLE_RATE}. */
export const WAVEFORM_PEAKS_PER_SECOND = 100;

/**
 * Time budget of a waveform read: ffmpeg decodes the whole track, tens of
 * seconds for a two-hour file. The file's controller is the real cancel.
 */
export const READ_WAVEFORM_TIMEOUT: Milliseconds = 10 * 60_000;

/** Bytes per sample of `s16le` PCM. */
const BYTES_PER_SAMPLE = 2;

/** Options of {@link readWaveform}. */
export type ReadWaveformOptions = {
  /** `1` folds the track into one envelope, `2` keeps left and right. */
  channels: WaveformChannels;
  /** Aborting kills ffmpeg and rethrows the runner's `cancelled` error. */
  signal?: AbortSignal;
  /**
   * Called with every batch of COMPLETED bucket peaks as they are folded,
   * with the index of the first bucket in the batch. The final result
   * also includes any partial bucket left at the end of the track.
   */
  onPeaks?: (peaks: Uint8Array, firstBucket: number) => void;
};

/** Result of {@link readWaveform}. */
export type ReadWaveformResult =
  | {
      /** Discriminant. */
      ok: true;
      /** The track's peaks. */
      value: Waveform;
    }
  | {
      /** Discriminant. */
      ok: false;
      /** Why the track could not be read. */
      error: QueryError;
    };

/** What {@link createPeakFolder} returns. */
export type PeakFolder = {
  /**
   * Folds a chunk of interleaved `s16le` PCM into the running buckets. A
   * frame split across two chunks is carried over, so chunk boundaries
   * never matter.
   *
   * @param chunk - The next bytes of the stream.
   * @returns The peaks of the buckets this chunk COMPLETED (may be empty).
   */
  push(chunk: Uint8Array): Uint8Array;
  /**
   * Flushes the last, partial bucket (if any frame reached it) and returns
   * every peak folded so far.
   *
   * @returns All peaks, interleaved per bucket.
   */
  finish(): Uint8Array;
};

/**
 * Creates a folder turning interleaved `s16le` PCM into max-abs peaks
 * (`0`–`255`) per bucket and channel — pure and incremental, so the runner's
 * chunks stream straight through it. Exported for its unit tests.
 *
 * @param channels - Channels interleaved in the PCM.
 * @param samplesPerBucket - Frames per bucket (`80` at 8 kHz and 100 buckets/s).
 * @returns The folder.
 * @example
 * ```ts
 * const folder = createPeakFolder(2, 80);
 * folder.push(chunk1);
 * folder.push(chunk2);
 * const peaks = folder.finish(); // [L0, R0, L1, R1, …]
 * ```
 */
export function createPeakFolder(
  channels: WaveformChannels,
  samplesPerBucket: number
): PeakFolder {
  const frameBytes = channels * BYTES_PER_SAMPLE;
  const batches: Uint8Array[] = [];
  let total = 0;
  let carry = Buffer.alloc(0);
  const bucketMax = new Array<number>(channels).fill(0);
  let framesInBucket = 0;

  /** Appends the current bucket's peaks to `out` and starts a new bucket. */
  const emitBucket = (out: number[]): void => {
    for (let channel = 0; channel < channels; channel++) {
      // 0–32768 → 0–255 (`-32768` is the one sample whose magnitude
      // shifts to 256, so clamp).
      out.push(Math.min(255, bucketMax[channel]! >> 7));
      bucketMax[channel] = 0;
    }
    framesInBucket = 0;
  };

  return {
    push(chunk) {
      const data =
        carry.length === 0 ? Buffer.from(chunk) : Buffer.concat([carry, chunk]);
      const frames = Math.floor(data.length / frameBytes);
      const completed: number[] = [];
      let offset = 0;
      for (let frame = 0; frame < frames; frame++) {
        for (let channel = 0; channel < channels; channel++) {
          const sample = Math.abs(data.readInt16LE(offset));
          if (sample > bucketMax[channel]!) {
            bucketMax[channel] = sample;
          }
          offset += BYTES_PER_SAMPLE;
        }
        framesInBucket += 1;
        if (framesInBucket === samplesPerBucket) {
          emitBucket(completed);
        }
      }
      carry = data.subarray(frames * frameBytes);
      const batch = Uint8Array.from(completed);
      if (batch.length > 0) {
        batches.push(batch);
        total += batch.length;
      }
      return batch;
    },
    finish() {
      const tail: number[] = [];
      if (framesInBucket > 0) {
        emitBucket(tail);
      }
      if (tail.length > 0) {
        batches.push(Uint8Array.from(tail));
        total += tail.length;
      }
      const peaks = new Uint8Array(total);
      let offset = 0;
      for (const batch of batches) {
        peaks.set(batch, offset);
        offset += batch.length;
      }
      return peaks;
    },
  };
}

/**
 * Reads one audio stream as waveform peaks (roadmap 5.6's last query):
 * `ffmpeg -map 0:N -ac <channels> -ar 8000 -f s16le pipe:1` decodes the
 * track — downmixed to mono or stereo — and {@link createPeakFolder} folds
 * the raw samples into max-abs peaks per 10 ms as they arrive. Stateless;
 * expected failures are data; an abort rethrows.
 *
 * @param binaries - The resolved ffmpeg path.
 * @param path - Absolute path of the media file.
 * @param streamIndex - The audio stream's container index.
 * @param options - Channel count, cancellation, and peak batch callback.
 * @returns The waveform, or the classified failure.
 * @example
 * ```ts
 * const result = await readWaveform({ ffmpeg }, '/media/sample.mkv', 1, { channels: 2 });
 * if (result.ok) console.log(result.value.peaks.length / 2, 'buckets');
 * ```
 */
export async function readWaveform(
  binaries: Pick<BinaryPaths, 'ffmpeg'>,
  path: string,
  streamIndex: number,
  { channels, signal, onPeaks }: ReadWaveformOptions
): Promise<ReadWaveformResult> {
  const folder = createPeakFolder(
    channels,
    WAVEFORM_SAMPLE_RATE / WAVEFORM_PEAKS_PER_SECOND
  );
  let folded = 0;
  try {
    await spawnBinary(
      binaries.ffmpeg,
      [
        '-v',
        'error',
        '-i',
        path,
        '-map',
        `0:${streamIndex}`,
        '-ac',
        String(channels),
        '-ar',
        String(WAVEFORM_SAMPLE_RATE),
        '-f',
        's16le',
        'pipe:1',
      ],
      {
        signal,
        timeout: READ_WAVEFORM_TIMEOUT,
        onStdoutData: (chunk) => {
          const batch = folder.push(chunk);
          if (batch.length === 0) return;
          onPeaks?.(batch, folded / channels);
          folded += batch.length;
        },
      }
    );
  } catch (error) {
    if (!isFfmpegError(error) || error.kind === 'cancelled') {
      throw error;
    }
    return { ok: false, error: classifyQueryFailure(error) };
  }
  return {
    ok: true,
    value: {
      channels,
      peaksPerSecond: WAVEFORM_PEAKS_PER_SECOND,
      peaks: folder.finish(),
    },
  };
}
