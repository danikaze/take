import { execFile, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { chmod, mkdir, mkdtemp, rename, rm, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';

import { Open } from 'unzipper';

import { probeBinaryVersion } from '@main/ffmpeg';
import { log } from '@main/logs';
import { BINARY_NAMES } from '@shared/api';
import type {
  BinaryPaths,
  FfmpegInstallProgress,
  SetPathsResult,
} from '@shared/api';

import type { InstallableBuild } from './build-catalog';

const execFileAsync = promisify(execFile);
const ARCHIVE_LIMIT = 512 * 1024 * 1024;
const TRANSFER_TIMEOUT = 15 * 60 * 1000;
const EXTRACTION_TIMEOUT = 2 * 60 * 1000;

type InstallOptions = {
  build: InstallableBuild;
  directory: string;
  platform: NodeJS.Platform;
  signal: AbortSignal;
  report: (progress: FfmpegInstallProgress) => void;
  activate: (paths: BinaryPaths) => Promise<SetPathsResult>;
  fetcher?: typeof fetch;
};

function archiveStream(onChunk: (chunk: Buffer) => void): Transform {
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      try {
        onChunk(chunk);
        callback(null, chunk);
      } catch (error) {
        callback(error as Error);
      }
    },
  });
}

/** Write just an explicitly selected regular binary to a main-owned path. */
async function extractZip(
  path: string,
  targets: ReadonlyMap<string, string>,
  signal: AbortSignal
): Promise<void> {
  const { files } = await Open.file(path);
  for (const [name, destination] of targets) {
    const entries = files.filter(
      (file) => file.type === 'File' && basename(file.path) === name
    );
    const [entry] = entries;
    if (entries.length !== 1 || !entry) {
      throw new Error(`The ZIP archive must contain one ${name}`);
    }
    await pipeline(
      entry.stream(),
      createWriteStream(destination, { flags: 'wx' }),
      { signal }
    );
  }
}

/** BtbN publishes Linux artifacts as tar.xz. Stream named members to files we own. */
async function extractTar(
  path: string,
  targets: ReadonlyMap<string, string>,
  signal: AbortSignal
): Promise<void> {
  const { stdout } = await execFileAsync('tar', ['-tf', path], { signal });
  const entries = stdout.trim().split(/\r?\n/);
  for (const [name, destination] of targets) {
    const matches = entries.filter((entry) => basename(entry) === name);
    const [entry] = matches;
    if (matches.length !== 1 || !entry) {
      throw new Error(`The tar archive must contain one ${name}`);
    }
    const process = spawn('tar', ['-xOf', path, '--', entry], {
      signal,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const exit = new Promise<void>((resolve, reject) => {
      process.once('error', reject);
      process.once('close', (code, signal) => {
        if (code === 0) {
          resolve();
        } else {
          reject(
            new Error(
              `Could not extract ${name} from the tar archive (tar ${signal ? `was stopped by ${signal}` : `exited with code ${code}`})`
            )
          );
        }
      });
    });
    try {
      await Promise.all([
        exit,
        pipeline(
          process.stdout,
          createWriteStream(destination, { flags: 'wx' }),
          { signal }
        ),
      ]);
    } finally {
      process.kill();
    }
  }
}

async function clean(path: string): Promise<void> {
  try {
    await rm(path, { recursive: true, force: true });
  } catch (error) {
    log.warn('Could not clean up the FFmpeg installation directory:', error);
  }
}

/** Download, verify and validate a matched pair before changing the active paths. */
export async function installFfmpegBuild({
  build,
  directory,
  platform,
  signal,
  report,
  activate,
  fetcher = fetch,
}: InstallOptions): Promise<void> {
  log.info(
    `Installing FFmpeg ${build.version} (${build.flavor}) from ${build.provider}`
  );
  await mkdir(directory, { recursive: true });
  const staging = await mkdtemp(join(directory, '.install-'));
  const installed = join(directory, randomUUID());
  const executableDirectory = join(staging, 'bin');
  const extension = platform === 'win32' ? '.exe' : '';
  const executables = {
    ffmpeg: `ffmpeg${extension}`,
    ffprobe: `ffprobe${extension}`,
  };
  let activated = false;

  try {
    await mkdir(executableDirectory);
    const transfers = new AbortController();
    const transferSignal = AbortSignal.any([
      signal,
      transfers.signal,
      AbortSignal.timeout(TRANSFER_TIMEOUT),
    ]);
    const failDownload = (url: string, error: unknown): never => {
      // Report the original failure once. Other transfers are aborted as a group.
      if (!signal.aborted && !transfers.signal.aborted) {
        log.warn(`FFmpeg archive download failed for ${url}:`, error);
      }
      transfers.abort(error);
      throw error;
    };
    const downloadFiles = await Promise.allSettled(
      build.downloads.map(async (archive) => {
        log.info(`Downloading FFmpeg archive from ${archive.url}`);
        try {
          const response = await fetcher(archive.url, {
            signal: transferSignal,
          });
          if (!response.ok || !response.body) {
            throw new Error(`The download returned HTTP ${response.status}`);
          }
          return response;
        } catch (error) {
          return failDownload(archive.url, error);
        }
      })
    );
    const responses = downloadFiles.map((result) => {
      if (result.status === 'rejected') {
        throw transfers.signal.reason ?? result.reason;
      }
      return result.value;
    });

    let received = 0;
    const sizes = responses.map((response, index) => {
      const length = Number(response.headers.get('content-length'));
      return build.downloads[index]?.size ?? (length > 0 ? length : undefined);
    });
    const total = sizes.every((size) => size !== undefined)
      ? sizes.reduce((sum, size) => sum + size, 0)
      : undefined;
    let lastUpdate = 0;
    const update = (phase: FfmpegInstallProgress['phase']): void =>
      report({ phase, received, total });
    update('download');
    const downloads = await Promise.allSettled(
      build.downloads.map(async (archive, index) => {
        try {
          const response = responses[index];
          if (!response?.body) {
            throw new Error('The provider returned an empty download');
          }
          const file = join(staging, String(index));
          const hash = createHash('sha256');
          let length = 0;
          await pipeline(
            Readable.fromWeb(response.body),
            archiveStream((chunk) => {
              length += chunk.length;
              if (length > ARCHIVE_LIMIT) {
                throw new Error(
                  'The archive exceeds the supported download size'
                );
              }
              hash.update(chunk);
              received += chunk.length;
              if (Date.now() - lastUpdate >= 100) {
                lastUpdate = Date.now();
                update('download');
              }
            }),
            createWriteStream(file, { flags: 'wx' }),
            { signal: transferSignal }
          );
          log.info(
            `Downloaded FFmpeg archive from ${archive.url} (${length} bytes)`
          );
          return { archive, file, hash: hash.digest('hex') };
        } catch (error) {
          return failDownload(archive.url, error);
        }
      })
    );

    signal.throwIfAborted();
    update('verify');
    const verified = downloads.map((result) => {
      if (result.status === 'rejected') {
        throw transfers.signal.reason ?? result.reason;
      }
      const { archive, hash } = result.value;
      if (hash !== archive.sha256) {
        throw new Error(
          'The SHA-256 checksum did not match. Refresh the version list and try again.',
          {
            cause: new Error(
              `${archive.url} expected ${archive.sha256}, received ${hash}`
            ),
          }
        );
      }
      log.info(`Verified SHA-256 for FFmpeg archive from ${archive.url}`);
      return result.value;
    });

    update('extract');
    const extractionSignal = AbortSignal.any([
      signal,
      AbortSignal.timeout(EXTRACTION_TIMEOUT),
    ]);
    for (const { archive, file } of verified) {
      const targets = new Map(
        archive.binaries.map((binary) => {
          const name = executables[binary];
          return [name, join(executableDirectory, name)];
        })
      );
      const extract = archive.format === 'zip' ? extractZip : extractTar;
      const names = [...targets.keys()].join(' and ');
      log.info(`Extracting ${names} from ${archive.url} (${archive.format})`);
      await extract(file, targets, extractionSignal);
      log.info(`Extracted ${names} from ${archive.url}`);
    }

    update('validate');
    log.info('Validating the extracted ffmpeg and ffprobe executables');
    const [ffmpegVersion, ffprobeVersion] = await Promise.all(
      BINARY_NAMES.map(async (binary) => {
        const path = join(executableDirectory, executables[binary]);
        if ((await stat(path)).size === 0) {
          throw new Error(`The extracted ${binary} executable was empty`);
        }
        if (platform !== 'win32') {
          await chmod(path, 0o755);
        }
        const result = await probeBinaryVersion(path, { signal });
        if (!result.ok || result.value.name !== binary) {
          const detail = result.ok
            ? `Expected ${binary}, but the executable identified itself as ${result.value.name}`
            : `${result.error.kind}: ${result.error.message}`;
          throw new Error(
            `The downloaded ${binary} could not run on this computer`,
            { cause: new Error(detail) }
          );
        }
        log.info(`Validated ${binary} ${result.value.version}`);
        return result.value.version;
      })
    );
    if (!ffmpegVersion || ffmpegVersion !== ffprobeVersion) {
      throw new Error(
        'The downloaded ffmpeg and ffprobe versions do not match',
        {
          cause: new Error(
            `ffmpeg reported ${ffmpegVersion}, ffprobe reported ${ffprobeVersion}`
          ),
        }
      );
    }
    await rename(executableDirectory, installed);
    signal.throwIfAborted();
    const result = await activate({
      ffmpeg: join(installed, executables.ffmpeg),
      ffprobe: join(installed, executables.ffprobe),
    });
    if (!result.ok) {
      log.warn('Could not activate the installed FFmpeg paths:', result.errors);
      throw new Error('The installed tools could not be activated');
    }
    activated = true;
    log.info(
      `Installed FFmpeg ${build.version} from ${build.provider} and activated the tools in ${installed}`
    );
  } finally {
    await clean(staging);
    if (!activated) {
      await clean(installed);
    }
  }
}
