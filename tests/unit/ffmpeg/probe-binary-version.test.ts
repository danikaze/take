import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

import {
  FfmpegError,
  parseVersionBanner,
  probeBinaryVersion,
} from '@main/ffmpeg';

import {
  createBinaryDirectory,
  createFakeBinary,
  FFMPEG_BANNER,
  FFPROBE_BANNER,
} from '../helpers/fake-binary';

describe('parseVersionBanner', () => {
  it('reads the binary and version off the first banner line', () => {
    expect(
      parseVersionBanner(
        `${FFMPEG_BANNER}\nbuilt with Apple clang version 21.0.0\nconfiguration: --prefix=/opt/homebrew`
      )
    ).toEqual({ name: 'ffmpeg', version: '9.0.1-test' });
    expect(parseVersionBanner(FFPROBE_BANNER)).toEqual({
      name: 'ffprobe',
      version: '9.0.1-test',
    });
  });

  it('accepts the version strings other builders print', () => {
    expect(parseVersionBanner('ffmpeg version n7.1-3-gabc Copyright')).toEqual({
      name: 'ffmpeg',
      version: 'n7.1-3-gabc',
    });
    expect(
      parseVersionBanner('ffprobe version N-115000-g1234567-20260101 Copyright')
    ).toEqual({ name: 'ffprobe', version: 'N-115000-g1234567-20260101' });
  });

  it('finds the banner after leading noise', () => {
    expect(
      parseVersionBanner(`some warning first\n${FFMPEG_BANNER}`)?.version
    ).toBe('9.0.1-test');
  });

  it('returns undefined for anything that is not ffmpeg or ffprobe', () => {
    expect(parseVersionBanner('avconv version 12.3')).toBeUndefined();
    expect(parseVersionBanner('ffmpeg 9.0.1')).toBeUndefined();
    expect(parseVersionBanner('')).toBeUndefined();
  });
});

describe('probeBinaryVersion', () => {
  it('reports a missing path as missing', async () => {
    const result = await probeBinaryVersion('/nonexistent/dir/ffmpeg');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('missing');
  });

  it.skipIf(process.platform === 'win32')(
    'reports a file the OS refuses to run as not-executable',
    async () => {
      const result = await probeBinaryVersion(fileURLToPath(import.meta.url));
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.kind).toBe('not-executable');
    }
  );

  it('reports a program that is not ffmpeg as not-ffmpeg, with its own complaint', async () => {
    // `node -version` is a bad option: exit 9, the complaint on stderr.
    const result = await probeBinaryVersion(process.execPath);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('not-ffmpeg');
    expect(result.error.message).toContain('bad option');
  });

  it('rethrows a cancellation rather than reporting it', async () => {
    await expect(
      probeBinaryVersion(process.execPath, { signal: AbortSignal.abort() })
    ).rejects.toBeInstanceOf(FfmpegError);
  });

  describe.skipIf(process.platform === 'win32')('against fake binaries', () => {
    let directory: string;

    beforeAll(async () => {
      directory = await createBinaryDirectory();
    });

    it('identifies ffmpeg and its version from the banner', async () => {
      const path = await createFakeBinary(directory, 'ffmpeg', FFMPEG_BANNER);
      await expect(probeBinaryVersion(path)).resolves.toEqual({
        ok: true,
        value: { name: 'ffmpeg', version: '9.0.1-test' },
      });
    });

    it('reads the name from the banner, not from the file name', async () => {
      const path = await createFakeBinary(directory, 'renamed', FFPROBE_BANNER);
      await expect(probeBinaryVersion(path)).resolves.toEqual({
        ok: true,
        value: { name: 'ffprobe', version: '9.0.1-test' },
      });
    });

    it('reports a program that runs but prints no banner as not-ffmpeg', async () => {
      const path = await createFakeBinary(directory, 'quiet', 'hello');
      const result = await probeBinaryVersion(path);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.kind).toBe('not-ffmpeg');
      expect(result.error.message).toContain(
        'no ffmpeg/ffprobe version banner'
      );
    });

    it('reports a non-zero exit as not-ffmpeg even with a banner', async () => {
      const path = await createFakeBinary(
        directory,
        'broken',
        FFMPEG_BANNER,
        2
      );
      const result = await probeBinaryVersion(path);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.kind).toBe('not-ffmpeg');
      expect(result.error.message).toContain('exited with code 2');
    });
  });
});
