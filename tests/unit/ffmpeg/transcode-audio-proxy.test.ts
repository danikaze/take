import { access, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

import {
  AUDIO_PROXY_FORMATS,
  audioProxyArgs,
  FfmpegError,
  transcodeAudioProxy,
} from '@main/ffmpeg';

import {
  createBinaryDirectory,
  createFakeFfmpeg,
  createFakeScript,
} from '../helpers/fake-binary';

/** The captured `-progress` stream of a real run (see `parse-progress.test.ts`). */
const PROGRESS_FILE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'fixtures',
  'progress',
  'sample-multitrack.mkv.progress'
);

/** Whether a file exists. */
const exists = (file: string): Promise<boolean> =>
  access(file).then(
    () => true,
    () => false
  );

describe('AUDIO_PROXY_FORMATS', () => {
  it('prefers Opus in WebM, falling back to AAC in MP4 — both Chromium-playable', () => {
    expect(AUDIO_PROXY_FORMATS.map((format) => format.encoder)).toEqual([
      'libopus',
      'aac',
    ]);
    expect(AUDIO_PROXY_FORMATS.map((format) => format.mimeType)).toEqual([
      'audio/webm',
      'audio/mp4',
    ]);
  });
});

describe('audioProxyArgs', () => {
  it('maps the one stream, downmixes to stereo and writes the format', () => {
    const [opus] = AUDIO_PROXY_FORMATS;
    expect(
      audioProxyArgs('/media/film.mkv', 2, opus!, '/tmp/proxies/a1.webm')
    ).toEqual([
      '-hide_banner',
      '-nostats',
      '-v',
      'error',
      '-progress',
      'pipe:1',
      '-y',
      '-i',
      '/media/film.mkv',
      '-map',
      '0:2',
      '-ac',
      '2',
      '-c:a',
      'libopus',
      '-compression_level',
      '0',
      '-b:a',
      '128k',
      '-f',
      'webm',
      '/tmp/proxies/a1.webm',
    ]);
  });
});

describe('transcodeAudioProxy', () => {
  it('reports a missing binary as data', async () => {
    const result = await transcodeAudioProxy(
      { ffmpeg: path.join(tmpdir(), 'take-no-such-ffmpeg') },
      '/media/film.mkv',
      1,
      path.join(tmpdir(), 'take-no-such-proxy')
    );
    expect(result).toMatchObject({
      ok: false,
      error: { kind: 'binary-missing' },
    });
  });

  it('rethrows a cancellation', async () => {
    await expect(
      transcodeAudioProxy(
        { ffmpeg: process.execPath },
        '/media/film.mkv',
        1,
        path.join(tmpdir(), 'take-cancelled-proxy'),
        { signal: AbortSignal.abort() }
      )
    ).rejects.toBeInstanceOf(FfmpegError);
  });

  describe.skipIf(process.platform === 'win32')('against fake binaries', () => {
    let binaries: string;

    beforeAll(async () => {
      binaries = await createBinaryDirectory();
    });

    /** A fresh output folder, so each test sees only its own files. */
    const outputs = (): Promise<string> =>
      mkdtemp(path.join(tmpdir(), 'take-proxy-out-'));

    it('writes the Opus proxy and reports the converted time', async () => {
      const folder = await outputs();
      const ffmpeg = await createFakeFfmpeg(binaries, 'ffmpeg-ok', {
        progressFile: PROGRESS_FILE,
        outputDirectory: folder,
      });
      const outTimes: number[] = [];
      const result = await transcodeAudioProxy(
        { ffmpeg },
        '/media/film.mkv',
        1,
        path.join(folder, 'proxy'),
        { onProgress: (outTime) => outTimes.push(outTime) }
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.path).toBe(path.join(folder, 'proxy.webm'));
      expect(result.value.format.encoder).toBe('libopus');
      expect(await exists(result.value.path)).toBe(true);
      expect(outTimes.length).toBeGreaterThan(0);
    });

    it('falls back to AAC when the build has no libopus', async () => {
      const folder = await outputs();
      const ffmpeg = await createFakeScript(
        binaries,
        'ffmpeg-no-opus',
        [
          'case "$*" in *libopus*)',
          `  printf '%s\\n' "[aost#0:0] Unknown encoder 'libopus'" "Error opening output files: Encoder not found" >&2`,
          '  exit 8;;',
          'esac',
          'for arg in "$@"; do last="$arg"; done',
          `printf 'aac' > "$last"`,
        ].join('\n')
      );
      const result = await transcodeAudioProxy(
        { ffmpeg },
        '/media/film.mkv',
        1,
        path.join(folder, 'proxy')
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.path).toBe(path.join(folder, 'proxy.m4a'));
      expect(result.value.format.mimeType).toBe('audio/mp4');
    });

    it('fails when the build has none of the encoders', async () => {
      const ffmpeg = await createFakeFfmpeg(binaries, 'ffmpeg-no-encoders', {
        stderr: ["Unknown encoder 'whatever'"],
        exitCode: 8,
      });
      const result = await transcodeAudioProxy(
        { ffmpeg },
        '/media/film.mkv',
        1,
        path.join(await outputs(), 'proxy')
      );
      expect(result).toMatchObject({ ok: false, error: { kind: 'failed' } });
      if (result.ok) return;
      expect(result.error.message).toContain('libopus, aac');
    });

    it('deletes a partial proxy when ffmpeg fails', async () => {
      const folder = await outputs();
      const ffmpeg = await createFakeFfmpeg(binaries, 'ffmpeg-fails', {
        outputDirectory: folder,
        stderr: ['Invalid data found when processing input'],
        exitCode: 1,
      });
      const result = await transcodeAudioProxy(
        { ffmpeg },
        '/media/film.mkv',
        1,
        path.join(folder, 'proxy')
      );
      expect(result).toMatchObject({ ok: false, error: { kind: 'failed' } });
      if (result.ok) return;
      expect(result.error.message).toContain('Invalid data found');
      expect(await exists(path.join(folder, 'proxy.webm'))).toBe(false);
    });
  });
});
