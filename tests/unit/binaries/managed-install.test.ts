import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { fetchFfmpegBuilds, installFfmpegBuild } from '@main/binaries';
import type { InstallableBuild } from '@main/binaries';
import { log } from '@main/logs';
import type { FfmpegInstallProgress, SetPathsResult } from '@shared/api';
import { formatLogMessage } from '@shared/logs';
import { compareFfmpegReleaseVersions } from '@shared/utils/ffmpeg-version';

const HASH = 'a'.repeat(64);

describe('comparing FFmpeg releases', () => {
  it('compares numeric versions despite provider-specific build suffixes', () => {
    expect(
      compareFfmpegReleaseVersions('9.1', 'n9.1-6-gb2efecda3d-20261128')
    ).toBe(0);
    expect(
      compareFfmpegReleaseVersions('9.1.0', '9.1-essentials_build-www.gyan.dev')
    ).toBe(0);
    expect(compareFfmpegReleaseVersions('9.10', 'n9.9-3-g123')).toBeGreaterThan(
      0
    );
    expect(compareFfmpegReleaseVersions('9.0', '9.0.2-static')).toBeLessThan(0);
    expect(compareFfmpegReleaseVersions('9.1', 'N-1234-g123')).toBeUndefined();
  });
});

describe('managed FFmpeg builds', () => {
  it('filters Windows assets for the running architecture and prefers Gyan on a tie', async () => {
    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.startsWith('https://www.gyan.dev/')) {
        const redirect = new Response(null);
        Object.defineProperty(redirect, 'url', {
          value: 'https://github.com/GyanD/codexffmpeg/releases/tag/9.1',
        });
        return redirect;
      }
      const gyan = url.includes('GyanD/codexffmpeg');
      const repo = gyan ? 'GyanD/codexffmpeg' : 'FFmpeg-Builds/FFmpeg-Builds';
      const names = gyan
        ? ['ffmpeg-9.1-essentials_build.zip']
        : [
            'ffmpeg-n8.10-latest-win64-gpl-8.10.zip',
            'ffmpeg-n9.1-latest-win64-gpl-9.1.zip',
            'ffmpeg-n9.1-latest-winarm64-gpl-9.1.zip',
            'ffmpeg-n9.1-latest-win64-gpl-shared-9.1.zip',
          ];
      const release = {
        tag_name: gyan ? '9.1' : 'latest',
        assets: names.map((name) => ({
          name,
          size: 100,
          digest: `sha256:${HASH}`,
          browser_download_url: `https://github.com/${repo}/releases/download/9.1/${name}`,
        })),
      };
      return Response.json(release);
    });

    const { builds, failures } = await fetchFfmpegBuilds(
      'win32',
      'x64',
      mockFetch
    );

    expect(failures).toEqual([]);
    expect(builds.map(({ provider, version }) => [provider, version])).toEqual([
      ['Gyan', '9.1'],
      ['BtbN', '9.1'],
      ['BtbN', '8.10'],
    ]);
  });

  it('discovers a matching Apple Silicon ZIP pair and ignores snapshots', async () => {
    const mockFetch = vi.fn<typeof fetch>(async (input, init) => {
      if (String(input).endsWith('/macos/arm64/release')) {
        return new Response(
          '<a href="/info/detail/macos/arm64/1795207104_9.1">9.1</a>' +
            '<a href="/info/detail/macos/arm64/1795207105_N-1234">snapshot</a>'
        );
      }
      if (String(input).endsWith('.sha256')) {
        return new Response(`${HASH}  file.zip`);
      }
      expect(init?.method).toBe('HEAD');
      return new Response(null, { headers: { 'content-length': '100' } });
    });

    const { builds, failures } = await fetchFfmpegBuilds(
      'darwin',
      'arm64',
      mockFetch
    );
    expect(failures).toEqual([]);
    expect(builds).toHaveLength(1);
    expect(builds[0]?.downloads).toMatchObject([
      { binaries: ['ffmpeg'], sha256: HASH, size: 100 },
      { binaries: ['ffprobe'], sha256: HASH, size: 100 },
    ]);
  });

  it('still offers compatible builds when one Linux provider is offline', async () => {
    const mockFetch = vi.fn<typeof fetch>(async (input, init) => {
      if (String(input).includes('api.github.com')) {
        throw new Error('offline');
      }
      if (String(input).endsWith('/linux/amd64/release')) {
        return new Response(
          '<a href="/info/detail/linux/amd64/123_9.1">9.1</a>'
        );
      }
      if (String(input).endsWith('.sha256')) {
        return new Response(HASH);
      }
      expect(init?.method).toBe('HEAD');
      return new Response(null, { status: 405 });
    });

    const info = vi.spyOn(log, 'info');
    try {
      const { builds, failures } = await fetchFfmpegBuilds(
        'linux',
        'x64',
        mockFetch
      );
      expect(failures).toEqual(['BtbN']);
      expect(builds).toHaveLength(1);
      expect(builds[0]?.downloads[0]?.size).toBeUndefined();
      expect(info).toHaveBeenCalledWith(
        'FFmpeg builds from Martin Riedl for linux-x64: 9.1 (Static release)'
      );
    } finally {
      info.mockRestore();
    }
  });

  it('logs HTTP lookup failures and nested network errors for rejected builds', async () => {
    const warn = vi.spyOn(log, 'warn');
    const checksumUrl =
      'https://ffmpeg.martin-riedl.de/download/linux/amd64/123_9.1/ffprobe.zip.sha256';
    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.startsWith('https://api.github.com/')) {
        return new Response(null, { status: 429 });
      }
      if (url.endsWith('/release')) {
        return new Response(
          '<a href="/info/detail/linux/amd64/123_9.1">9.1</a>'
        );
      }
      if (url === checksumUrl) {
        throw new TypeError('fetch failed', { cause: new Error('ENOTFOUND') });
      }
      return new Response(HASH);
    });

    try {
      const { failures } = await fetchFfmpegBuilds('linux', 'x64', mockFetch);
      expect(failures).toHaveLength(2);
      const messages = warn.mock.calls.map(formatLogMessage);
      expect(messages).toEqual(
        expect.arrayContaining([
          expect.stringMatching(
            /BtbN.*linux-x64.*[\s\S]*releases\/tags\/latest returned HTTP 429/
          ),
          expect.stringContaining(checksumUrl),
        ])
      );
      expect(
        messages.find((message) => message.includes(checksumUrl))
      ).toContain('ENOTFOUND');
    } finally {
      warn.mockRestore();
    }
  });
});

describe('installing a managed tool pair', () => {
  it.each([
    'valid',
    'download failed',
    'bad checksum',
    'different versions',
    'cancelled',
  ] as const)(
    'handles a %s tar.xz download without publishing partial paths',
    { skip: process.platform !== 'linux' },
    async (scenario) => {
      const directory = await mkdtemp(join(tmpdir(), 'take-ffmpeg-install-'));
      const info = vi.spyOn(log, 'info');
      const warn = vi.spyOn(log, 'warn');
      try {
        const members = join(directory, 'members');
        await mkdir(members);
        await writeFile(
          join(members, 'ffmpeg'),
          "#!/bin/sh\nprintf 'ffmpeg version 9.1\\n'\n"
        );
        const probeVersion = scenario === 'different versions' ? '9.0' : '9.1';
        await writeFile(
          join(members, 'ffprobe'),
          `#!/bin/sh\nprintf 'ffprobe version ${probeVersion}\\n'\n`
        );
        const archive = join(directory, 'tools.tar.xz');
        execFileSync('tar', [
          '-cJf',
          archive,
          '-C',
          members,
          'ffmpeg',
          'ffprobe',
        ]);
        const content = await readFile(archive);
        const hash = createHash('sha256').update(content).digest('hex');
        const build: InstallableBuild = {
          id: 'test',
          provider: 'BtbN',
          flavor: 'Static GPL',
          version: '9.1',
          downloads: [
            {
              url: 'https://example.com/tools.tar.xz',
              format: 'tar.xz',
              sha256: scenario === 'bad checksum' ? HASH : hash,
              size: content.length,
              binaries: ['ffmpeg', 'ffprobe'],
            },
          ],
        };

        const managed = join(directory, 'managed');
        const activate = vi.fn(async (): Promise<SetPathsResult> => ({
          ok: true,
          status: {
            ffmpeg: { source: 'configured' },
            ffprobe: { source: 'configured' },
          },
        }));
        const abort = new AbortController();
        const progress: FfmpegInstallProgress[] = [];
        const install = installFfmpegBuild({
          build,
          directory: managed,
          platform: 'linux',
          signal: abort.signal,
          activate,
          fetcher: async () =>
            scenario === 'download failed'
              ? new Response(null, { status: 503 })
              : new Response(new Uint8Array(content)),
          report: (value) => {
            progress.push(value);
            if (scenario === 'cancelled' && value.phase === 'download') {
              abort.abort();
            }
          },
        });

        if (scenario === 'valid') {
          await install;
          expect(activate).toHaveBeenCalledOnce();
          expect(await readdir(managed)).toHaveLength(1);
          expect(info.mock.calls.map(formatLogMessage)).toEqual(
            expect.arrayContaining([
              expect.stringContaining(
                'Downloading FFmpeg archive from https://example.com/tools.tar.xz'
              ),
              expect.stringContaining(`(${content.length} bytes)`),
              expect.stringContaining('Verified SHA-256'),
              expect.stringContaining('Extracted ffmpeg and ffprobe'),
              expect.stringContaining('Validated ffprobe 9.1'),
              expect.stringContaining(
                'Installed FFmpeg 9.1 from BtbN and activated'
              ),
            ])
          );
          expect(progress.at(-1)).toMatchObject({
            phase: 'validate',
            received: content.length,
            total: content.length,
          });
        } else {
          const errors = {
            'download failed': /HTTP 503/,
            'bad checksum': /SHA-256 checksum did not match/,
            'different versions': /versions do not match/,
            'cancelled': /abort/i,
          };
          await expect(install).rejects.toThrow(errors[scenario]);
          if (scenario === 'download failed') {
            expect(warn.mock.calls.map(formatLogMessage)).toEqual([
              expect.stringMatching(
                /download failed for https:\/\/example\.com\/tools\.tar\.xz:[\s\S]*HTTP 503/
              ),
            ]);
          }
          expect(activate).not.toHaveBeenCalled();
          expect(await readdir(managed)).toEqual([]);
        }
      } finally {
        info.mockRestore();
        warn.mockRestore();
        await rm(directory, { recursive: true, force: true });
      }
    }
  );
});
