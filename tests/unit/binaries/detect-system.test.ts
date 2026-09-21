import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import { beforeAll, describe, expect, it, vi } from 'vitest';

import {
  detectSystem,
  parseShellLookup,
  systemBinaryDirectories,
} from '@main/binaries';
import type { BinaryVersionResult } from '@main/ffmpeg';
import type { BinaryName } from '@shared/api';

import {
  createBinaryDirectory,
  createFakeBinary,
  FFMPEG_BANNER,
  FFPROBE_BANNER,
} from '../helpers/fake-binary';

describe('systemBinaryDirectories', () => {
  it('lists the macOS package-manager prefixes, Homebrew on Apple silicon first', () => {
    expect(systemBinaryDirectories('darwin', {})).toEqual([
      '/opt/homebrew/bin',
      '/usr/local/bin',
      '/opt/local/bin',
    ]);
  });

  it('lists the Linux distribution, local and snap prefixes', () => {
    expect(systemBinaryDirectories('linux', {})).toEqual([
      '/usr/bin',
      '/usr/local/bin',
      '/snap/bin',
    ]);
  });

  it('derives the Windows shim folders from the environment', () => {
    expect(
      systemBinaryDirectories('win32', {
        LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local',
        USERPROFILE: 'C:\\Users\\u',
        ProgramData: 'C:\\ProgramData',
      })
    ).toEqual([
      'C:\\Users\\u\\AppData\\Local\\Microsoft\\WinGet\\Links',
      'C:\\Users\\u\\scoop\\shims',
      'C:\\ProgramData\\chocolatey\\bin',
    ]);
  });

  it('honors the scoop and Chocolatey install overrides, and skips unknown per-user roots', () => {
    expect(
      systemBinaryDirectories('win32', {
        SCOOP: 'D:\\scoop',
        ChocolateyInstall: 'D:\\choco',
      })
    ).toEqual(['D:\\scoop\\shims', 'D:\\choco\\bin']);
  });
});

describe('parseShellLookup', () => {
  it('keeps the absolute paths and drops everything else', () => {
    expect(
      parseShellLookup(
        [
          '/opt/homebrew/bin/ffmpeg',
          'ffprobe: aliased to /usr/local/bin/ffprobe -hide_banner',
          '',
          '  /usr/local/bin/ffprobe  ',
          'C:\\tools\\ffmpeg.exe',
          'not found',
        ].join('\n')
      )
    ).toEqual([
      '/opt/homebrew/bin/ffmpeg',
      '/usr/local/bin/ffprobe',
      'C:\\tools\\ffmpeg.exe',
    ]);
  });
});

/**
 * A probe answering by file name: `ffmpeg`/`ffprobe` identify as
 * themselves, `impostor` claims to be ffprobe, anything else fails.
 */
const probeByName = vi.fn(
  async (candidate: string): Promise<BinaryVersionResult> => {
    const name = path.basename(candidate);
    if (name === 'ffmpeg' || name === 'ffprobe') {
      return { ok: true, value: { name, version: '1.2.3' } };
    }
    if (name === 'impostor') {
      return { ok: true, value: { name: 'ffprobe', version: '9.9.9' } };
    }
    return {
      ok: false,
      error: { kind: 'not-ffmpeg', message: `${candidate} is not ffmpeg` },
    };
  }
);

describe.skipIf(process.platform === 'win32')('detectSystem', () => {
  let full: string;
  let ffprobeOnly: string;
  let empty: string;

  beforeAll(async () => {
    full = await createBinaryDirectory();
    await createFakeBinary(full, 'ffmpeg', FFMPEG_BANNER);
    await createFakeBinary(full, 'ffprobe', FFPROBE_BANNER);
    ffprobeOnly = await createBinaryDirectory();
    await createFakeBinary(ffprobeOnly, 'ffprobe', FFPROBE_BANNER);
    // A non-executable `ffmpeg` next to it: skipped without a probe.
    await writeFile(path.join(ffprobeOnly, 'ffmpeg'), 'not a program');
    empty = await createBinaryDirectory();
  });

  const detect = (directories: string[]) =>
    detectSystem({
      directories,
      shellLookup: false,
      probe: probeByName,
      platform: 'darwin',
    });

  it('finds and probes the executables in the given directories', async () => {
    await expect(detect([full])).resolves.toEqual({
      ffmpeg: [{ path: path.join(full, 'ffmpeg'), version: '1.2.3' }],
      ffprobe: [{ path: path.join(full, 'ffprobe'), version: '1.2.3' }],
    });
  });

  it('keeps directory order, deduplicates a repeated directory, skips non-executables', async () => {
    probeByName.mockClear();
    const found = await detect([ffprobeOnly, full, full]);
    expect(found.ffmpeg).toEqual([
      { path: path.join(full, 'ffmpeg'), version: '1.2.3' },
    ]);
    expect(found.ffprobe.map((entry) => entry.path)).toEqual([
      path.join(ffprobeOnly, 'ffprobe'),
      path.join(full, 'ffprobe'),
    ]);
    expect(probeByName).not.toHaveBeenCalledWith(
      path.join(ffprobeOnly, 'ffmpeg'),
      expect.anything()
    );
  });

  it('drops a candidate whose banner names the other binary', async () => {
    const directory = await createBinaryDirectory();
    await createFakeBinary(directory, 'ffmpeg', FFPROBE_BANNER);
    const found = await detectSystem({
      directories: [directory],
      shellLookup: false,
      platform: 'darwin',
      // The real probe: the file is named ffmpeg but prints ffprobe's banner.
    });
    expect(found).toEqual({ ffmpeg: [], ffprobe: [] });
  });

  it('finds nothing in empty directories', async () => {
    await expect(detect([empty])).resolves.toEqual({ ffmpeg: [], ffprobe: [] });
  });

  it('accepts the real probe against the fake binaries', async () => {
    const found = await detectSystem({
      directories: [full],
      shellLookup: false,
      platform: 'darwin',
    });
    const names: BinaryName[] = ['ffmpeg', 'ffprobe'];
    for (const name of names) {
      expect(found[name]).toEqual([
        { path: path.join(full, name), version: '9.0.1-test' },
      ]);
    }
  });
});
