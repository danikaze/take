import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

import { FfmpegError, readSubtitleStream } from '@main/ffmpeg';

import {
  createBinaryDirectory,
  createFakeBinary,
  createFakeBinaryPrintingFile,
} from '../helpers/fake-binary';

const FIXTURE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'fixtures',
  'srt',
  'sample-multitrack.mkv.3.srt'
);

describe('readSubtitleStream', () => {
  it('reports a missing ffmpeg as binary-missing', async () => {
    const result = await readSubtitleStream(
      { ffmpeg: '/nonexistent/dir/ffmpeg' },
      '/media/sample.mkv',
      3
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('binary-missing');
  });

  it('rethrows a cancellation', async () => {
    await expect(
      readSubtitleStream({ ffmpeg: process.execPath }, '/media/x.mkv', 3, {
        signal: AbortSignal.abort(),
      })
    ).rejects.toBeInstanceOf(FfmpegError);
  });

  describe.skipIf(process.platform === 'win32')('against fake binaries', () => {
    let directory: string;

    beforeAll(async () => {
      directory = await createBinaryDirectory();
    });

    it('parses the SRT a fake ffmpeg prints into cues, tags kept', async () => {
      const ffmpeg = await createFakeBinaryPrintingFile(
        directory,
        'ffmpeg',
        FIXTURE
      );
      const result = await readSubtitleStream(
        { ffmpeg },
        '/media/sample.mkv',
        3
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value).toHaveLength(3);
      expect(result.value[2]).toEqual({
        start: 4500,
        end: 5800,
        text: '<i>Run!</i>',
      });
    });

    it('reports a non-zero exit as failed with the complaint (a bitmap stream)', async () => {
      const ffmpeg = await createFakeBinary(
        directory,
        'refusing',
        'Subtitle encoding currently only possible from text to text or bitmap to bitmap',
        1
      );
      const result = await readSubtitleStream(
        { ffmpeg },
        '/media/sample.mkv',
        6
      );
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.kind).toBe('failed');
      expect(result.error.message).toContain('exited with code 1');
    });

    it('answers no cues for a stream that prints nothing', async () => {
      const ffmpeg = await createFakeBinary(directory, 'silent', '');
      const result = await readSubtitleStream(
        { ffmpeg },
        '/media/sample.mkv',
        3
      );
      expect(result).toEqual({ ok: true, value: [] });
    });
  });
});
