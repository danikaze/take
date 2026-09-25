import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import { beforeAll, describe, expect, it } from 'vitest';

import {
  createPeakFolder,
  FfmpegError,
  readWaveform,
  WAVEFORM_PEAKS_PER_SECOND,
  WAVEFORM_SAMPLE_RATE,
} from '@main/ffmpeg';

import {
  createBinaryDirectory,
  createFakeBinaryPrintingFile,
} from '../helpers/fake-binary';

/** Interleaved `s16le` PCM from per-channel sample arrays. */
function pcm(channels: readonly (readonly number[])[]): Buffer {
  const frames = channels[0]?.length ?? 0;
  const buffer = Buffer.alloc(frames * channels.length * 2);
  let offset = 0;
  for (let frame = 0; frame < frames; frame++) {
    for (const channel of channels) {
      buffer.writeInt16LE(channel[frame] ?? 0, offset);
      offset += 2;
    }
  }
  return buffer;
}

/** `count` samples of a constant value. */
const flat = (value: number, count: number): number[] =>
  new Array<number>(count).fill(value);

describe('createPeakFolder', () => {
  it('folds each bucket to the max-abs sample, scaled to a byte', () => {
    const folder = createPeakFolder(1, 4);
    const peaks = folder.push(
      pcm([[100, -32768, 50, 0, 0, 0, 0, 12800, 1, 1, 1, 1]])
    );
    // 32768 → 255 (clamped by the 15-bit shift), 12800 → 100, 1 → 0.
    expect(Array.from(peaks)).toEqual([255, 100, 0]);
    expect(Array.from(folder.finish())).toEqual([255, 100, 0]);
  });

  it('keeps the channels apart, interleaved per bucket', () => {
    const folder = createPeakFolder(2, 2);
    folder.push(pcm([flat(12800, 4), flat(0, 4)]));
    expect(Array.from(folder.finish())).toEqual([100, 0, 100, 0]);
  });

  it('is independent of chunk boundaries, even mid-frame', () => {
    const samples = [
      [3000, -6000, 9000, 12000, 15000],
      [1000, 2000, 3000, 4000, 5000],
    ];
    const whole = pcm(samples);
    const oneGo = createPeakFolder(2, 2);
    oneGo.push(whole);
    const expected = Array.from(oneGo.finish());
    expect(expected).toEqual([46, 15, 93, 31, 117, 39]);

    const bitByBit = createPeakFolder(2, 2);
    for (let offset = 0; offset < whole.length; offset += 3) {
      bitByBit.push(whole.subarray(offset, offset + 3));
    }
    expect(Array.from(bitByBit.finish())).toEqual(expected);
  });

  it('flushes a trailing partial bucket and reports completed buckets per push', () => {
    const folder = createPeakFolder(1, 3);
    expect(Array.from(folder.push(pcm([[128, 256]])))).toEqual([]);
    expect(Array.from(folder.push(pcm([[384, 512]])))).toEqual([3]);
    expect(Array.from(folder.finish())).toEqual([3, 4]);
  });

  it('returns nothing for no samples', () => {
    expect(createPeakFolder(2, 80).finish()).toHaveLength(0);
  });
});

describe('readWaveform', () => {
  it('reports a missing ffmpeg as binary-missing', async () => {
    const result = await readWaveform(
      { ffmpeg: '/nonexistent/dir/ffmpeg' },
      '/media/sample.mkv',
      1,
      { channels: 1 }
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('binary-missing');
  });

  it('rethrows a cancellation', async () => {
    await expect(
      readWaveform({ ffmpeg: process.execPath }, '/media/x.mkv', 1, {
        channels: 1,
        signal: AbortSignal.abort(),
      })
    ).rejects.toBeInstanceOf(FfmpegError);
  });

  describe.skipIf(process.platform === 'win32')('against a fake ffmpeg', () => {
    let directory: string;
    const samplesPerBucket = WAVEFORM_SAMPLE_RATE / WAVEFORM_PEAKS_PER_SECOND;

    beforeAll(async () => {
      directory = await createBinaryDirectory();
    });

    it('folds the PCM a fake ffmpeg prints into stereo peaks, silent right channel flat', async () => {
      // One second: a loud left channel, a silent right one.
      const left = flat(16384, WAVEFORM_SAMPLE_RATE);
      const right = flat(0, WAVEFORM_SAMPLE_RATE);
      const pcmPath = path.join(directory, 'stereo.pcm');
      await writeFile(pcmPath, pcm([left, right]));
      const ffmpeg = await createFakeBinaryPrintingFile(
        directory,
        'ffmpeg',
        pcmPath
      );
      const batches: number[] = [];
      const result = await readWaveform({ ffmpeg }, '/media/sample.mkv', 1, {
        channels: 2,
        onPeaks: (peaks, firstBucket) =>
          batches.push(firstBucket, peaks.length),
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.channels).toBe(2);
      expect(result.value.peaksPerSecond).toBe(WAVEFORM_PEAKS_PER_SECOND);
      expect(result.value.peaks).toHaveLength(WAVEFORM_PEAKS_PER_SECOND * 2);
      expect(result.value.peaks[0]).toBe(128);
      expect(result.value.peaks[1]).toBe(0);
      expect(result.value.peaks.at(-2)).toBe(128);
      expect(result.value.peaks.at(-1)).toBe(0);
      // The seam saw every completed bucket, first bucket indexes in order.
      expect(batches[0]).toBe(0);
      expect(
        batches.filter((_, i) => i % 2 === 1).reduce((a, b) => a + b, 0)
      ).toBe(WAVEFORM_PEAKS_PER_SECOND * 2);
      expect(samplesPerBucket).toBe(80);
    });

    it('folds a mono half second into 50 buckets', async () => {
      const pcmPath = path.join(directory, 'mono.pcm');
      await writeFile(pcmPath, pcm([flat(-32768, WAVEFORM_SAMPLE_RATE / 2)]));
      const ffmpeg = await createFakeBinaryPrintingFile(
        directory,
        'ffmpeg-mono',
        pcmPath
      );
      const result = await readWaveform({ ffmpeg }, '/media/sample.mkv', 1, {
        channels: 1,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.peaks).toHaveLength(50);
      expect(Array.from(result.value.peaks).every((peak) => peak === 255)).toBe(
        true
      );
    });
  });
});
