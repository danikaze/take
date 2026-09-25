import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

import { FfmpegError, probeMedia } from '@main/ffmpeg';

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
  'ffprobe',
  'sample-multitrack.mkv.json'
);

describe('probeMedia', () => {
  it('reports a missing ffprobe as binary-missing', async () => {
    const result = await probeMedia(
      { ffprobe: '/nonexistent/dir/ffprobe' },
      '/media/sample.mkv'
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('binary-missing');
  });

  it('reports a program that prints no stream listing as failed', async () => {
    // `node -v …` prints node's version and exits 0: not ffprobe output.
    const result = await probeMedia(
      { ffprobe: process.execPath },
      '/media/x.mkv'
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('failed');
    expect(result.error.message).toContain('no parsable stream listing');
  });

  it('rethrows a cancellation', async () => {
    await expect(
      probeMedia({ ffprobe: process.execPath }, '/media/x.mkv', {
        signal: AbortSignal.abort(),
      })
    ).rejects.toBeInstanceOf(FfmpegError);
  });

  describe.skipIf(process.platform === 'win32')('against fake binaries', () => {
    let directory: string;

    beforeAll(async () => {
      directory = await createBinaryDirectory();
    });

    it('parses the JSON a fake ffprobe prints into the file and its streams', async () => {
      const ffprobe = await createFakeBinaryPrintingFile(
        directory,
        'ffprobe',
        FIXTURE
      );
      const result = await probeMedia(
        { ffprobe },
        '/media/sample-multitrack.mkv'
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.file).toMatchObject({
        name: 'sample-multitrack.mkv',
        container: 'mkv',
        duration: 6023,
      });
      expect(result.value.streams).toHaveLength(7);
      expect(result.value.streams[3]).toMatchObject({
        type: 'subtitle',
        codec: 'subrip',
        language: 'eng',
      });
    });

    it('reports output that is not a stream listing as failed', async () => {
      const ffprobe = await createFakeBinary(
        directory,
        'chatty',
        '{ "nope": 1 }'
      );
      const result = await probeMedia({ ffprobe }, '/media/x.mkv');
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.kind).toBe('failed');
      expect(result.error.message).toContain('no parsable stream listing');
    });

    it('reports a non-zero exit as failed even when JSON was printed (a corrupt file)', async () => {
      const ffprobe = await createFakeBinary(
        directory,
        'rejecting',
        '{\n\n}',
        1
      );
      const result = await probeMedia({ ffprobe }, '/media/corrupted.mp4');
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.kind).toBe('failed');
      expect(result.error.message).toContain('exited with code 1');
    });
  });
});
