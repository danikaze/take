import { join } from 'node:path';

import { app } from 'electron';

import {
  createBinaryResolver,
  fetchFfmpegBuilds,
  installFfmpegBuild,
} from '@main/binaries';
import type { BinaryResolver, InstallableBuild } from '@main/binaries';
import { log } from '@main/logs';
import { readSetting, writeSetting } from '@main/settings';
import {
  BINARY_NAMES,
  isBinaryPaths,
  isFfmpegReady,
  isFfmpegSource,
} from '@shared/api';
import type { AppApi, FfmpegStatus } from '@shared/api';
import { compareFfmpegReleaseVersions } from '@shared/utils/ffmpeg-version';
import { isUpdateDue } from '@shared/utils/update-schedule';

import { pickFile } from './dialogs';
import { emitApiEvent } from './events';

/**
 * The one binary resolver of the process (see `src/main/binaries`), created
 * on first use — like the job manager — over main's settings module, and
 * forwarding every change to the renderer as the `ffmpeg.statusChanged`
 * push event (roadmap 4.5). Creation kicks off the launch resolution at
 * once, so the snapshot is usually ready before the renderer asks.
 */
let resolver: BinaryResolver | undefined;
let catalog = new Map<string, InstallableBuild>();
let catalogRequest: ReturnType<typeof fetchFfmpegBuilds> | undefined;
let installation: AbortController | undefined;
const managedDirectory = (): string =>
  join(app.getPath('userData'), 'bin', `${process.platform}-${process.arch}`);

/**
 * Logs a new resolution snapshot, one entry per binary: what resolved
 * (`info`), or why it didn't (`warn` — the app is degraded without it).
 */
function logStatus(status: FfmpegStatus): void {
  for (const name of BINARY_NAMES) {
    const { source, path, version, error } = status[name];
    if (version !== undefined) {
      log.info(`${name} ${version} resolved (${source}): ${path}`);
    } else if (error) {
      log.warn(
        `${name}: the configured path ${path} failed its probe (${error.kind}): ${error.message}`
      );
    } else {
      log.warn(`${name}: no path is configured and none was detected`);
    }
  }
}

/**
 * The resolver, created on first use (see {@link resolver}). `registerAppApi`
 * calls this at app ready so resolution starts before the first IPC call;
 * the job service will ask it for the paths before each run.
 *
 * @returns The process's binary resolver.
 */
export function getBinaryResolver(): BinaryResolver {
  if (resolver) return resolver;
  resolver = createBinaryResolver({
    readConfiguration: () => readSetting('ffmpegConfiguration'),
    writeConfiguration: (config) => writeSetting('ffmpegConfiguration', config),
    readLegacyPaths: () => ({
      ffmpeg: readSetting('ffmpegPath'),
      ffprobe: readSetting('ffprobePath'),
    }),
    managedDirectory: managedDirectory(),
  });
  resolver.on('changed', (resolution) => {
    logStatus(resolution.active);
    emitApiEvent('ffmpeg.statusChanged', resolution);
  });
  void resolver.resolve().catch((error: unknown) => {
    log.error('Initial FFmpeg resolution failed:', error);
  });
  return resolver;
}

async function logUpdateResult(
  latest: string,
  partial: boolean
): Promise<void> {
  const { managed } = await getBinaryResolver().resolution();
  const installed = isFfmpegReady(managed) ? managed.ffmpeg.version : undefined;
  if (!installed) {
    log.info(
      `FFmpeg update check: latest available version is ${latest}. No usable Take-managed pair is installed.`
    );
    return;
  }

  const comparison = compareFfmpegReleaseVersions(latest, installed);
  if (comparison !== undefined && comparison > 0) {
    log.info(`FFmpeg update available: ${installed} → ${latest}.`);
  } else if (comparison === undefined) {
    log.info(
      `FFmpeg update check: could not compare installed version ${installed} with available version ${latest}.`
    );
  } else if (partial) {
    log.info(
      `FFmpeg update check: no newer build found for ${installed}. Some providers could not be checked.`
    );
  } else {
    log.info(
      `FFmpeg ${installed} is up to date. Latest available version: ${latest}.`
    );
  }
}

function requestCatalog(): ReturnType<typeof fetchFfmpegBuilds> {
  catalogRequest ??= fetchFfmpegBuilds(process.platform, process.arch)
    .then(async (result) => {
      const newest = result.builds[0]?.version;
      if (newest) {
        const previous = readSetting('ffmpegUpdateCheck')?.latestVersion;
        // A partial catalog can omit a newer build we already saw.
        const keepPrevious =
          previous &&
          result.failures.length > 0 &&
          (compareFfmpegReleaseVersions(previous, newest) ?? 0) > 0;
        const check = {
          checkedAt: Date.now(),
          latestVersion: keepPrevious ? previous : newest,
        };
        writeSetting('ffmpegUpdateCheck', check);
        emitApiEvent('ffmpeg.updateCheckChanged', check);
        await logUpdateResult(newest, result.failures.length > 0).catch(
          (error: unknown) => {
            log.warn(
              `FFmpeg update check: found version ${newest} but could not read the installed version:`,
              error
            );
          }
        );
      } else if (result.failures.length > 0) {
        log.warn(
          'FFmpeg update check failed: no compatible builds could be retrieved.'
        );
      } else {
        log.info('FFmpeg update check: no compatible builds available.');
      }
      return result;
    })
    .finally(() => {
      catalogRequest = undefined;
    });
  return catalogRequest;
}

const CHECK_SCHEDULE_INTERVAL_MS = 60_000;
const AUTOMATIC_RETRY_INTERVAL_MS = 60 * 60 * 1000;
let updateTimer: NodeJS.Timeout | undefined;
let lastAutomaticAttempt: number | undefined;

async function checkScheduledUpdates(startup: boolean): Promise<void> {
  const due = (): boolean => {
    const schedule = readSetting('ffmpegUpdateSchedule');
    const lastCheck = readSetting('ffmpegUpdateCheck');
    const now = Date.now();
    return (
      isUpdateDue(schedule, lastCheck?.checkedAt, now, startup) &&
      (lastAutomaticAttempt === undefined ||
        lastAutomaticAttempt > now ||
        now - lastAutomaticAttempt >= AUTOMATIC_RETRY_INTERVAL_MS)
    );
  };

  if (!due()) return;
  const { managed } = await getBinaryResolver().resolution();
  if (!isFfmpegReady(managed) || !due()) return;
  lastAutomaticAttempt = Date.now();
  await requestCatalog();
}

/** Start after the first window is visible. Closing or reopening it on macOS keeps the schedule. */
export function startFfmpegUpdateChecks(): void {
  if (updateTimer) return;
  const check = (startup: boolean): void => {
    void checkScheduledUpdates(startup).catch((error: unknown) => {
      log.warn('Automatic FFmpeg update check failed:', error);
    });
  };
  check(true);
  updateTimer = setInterval(() => check(false), CHECK_SCHEDULE_INTERVAL_MS);
  updateTimer.unref();
}

/**
 * Implementations of the `ffmpeg` API namespace (contract in
 * `src/shared/api/ffmpeg.ts`) over the binary resolver. Thin by design:
 * validate the untrusted argument, forward, return plain data — the new
 * snapshot also reaches the renderer as an event. Typing the object as
 * `AppApi['ffmpeg']` keeps it in sync with the contract.
 */
export const ffmpegHandlers: AppApi['ffmpeg'] = {
  async getStatus() {
    return getBinaryResolver().current();
  },

  async getResolution() {
    return getBinaryResolver().resolution();
  },

  async selectSource(source, useDetection = false) {
    if (
      !isFfmpegSource(source) ||
      typeof useDetection !== 'boolean' ||
      (useDetection && source !== 'system')
    ) {
      throw new Error('Invalid FFmpeg source');
    }
    return getBinaryResolver().selectSource(source, useDetection);
  },

  async detectSystem() {
    return getBinaryResolver().detect();
  },

  async setPaths(paths) {
    // IPC arguments are untrusted: one string per binary, nothing else.
    if (!isBinaryPaths(paths)) {
      throw new Error(`Invalid binary paths: ${JSON.stringify(paths)}`);
    }
    const result = await getBinaryResolver().setPaths(paths);
    if (result.ok) {
      log.info(
        `Binary paths set (an empty one means auto-detect): ffmpeg "${paths.ffmpeg}", ffprobe "${paths.ffprobe}"`
      );
    } else {
      log.warn('Binary paths rejected, nothing stored:', result.errors);
    }
    return result;
  },
  async listBuilds() {
    const result = await requestCatalog();
    catalog = new Map(result.builds.map((build) => [build.id, build]));
    return result;
  },

  async getUpdateCheck() {
    return readSetting('ffmpegUpdateCheck');
  },

  async installBuild(id, useInstalled = false) {
    if (typeof useInstalled !== 'boolean')
      throw new TypeError('Invalid FFmpeg activation option');
    const build = catalog.get(id);
    if (!build) {
      return {
        ok: false,
        error: 'Refresh the version list and select a build.',
      };
    }
    if (installation) {
      return { ok: false, error: 'An FFmpeg installation is already running.' };
    }
    installation = new AbortController();
    try {
      await installFfmpegBuild({
        build,
        directory: managedDirectory(),
        platform: process.platform,
        signal: installation.signal,
        report: (progress) => emitApiEvent('ffmpeg.installProgress', progress),
        register: (paths) =>
          getBinaryResolver().registerManaged(paths, useInstalled),
      });
      return { ok: true };
    } catch (error) {
      if (installation.signal.aborted) {
        log.info(
          `Cancelled installation of FFmpeg ${build.version} from ${build.provider}`
        );
        return { ok: false, error: 'Download cancelled.' };
      }
      log.warn(
        `Installation of FFmpeg ${build.version} from ${build.provider} failed:`,
        error
      );
      const message =
        error instanceof Error
          ? error.message
          : 'Try again or choose another version.';
      return {
        ok: false,
        error:
          message === 'fetch failed'
            ? 'Could not reach the download provider. Check your connection and try again.'
            : message,
      };
    } finally {
      installation = undefined;
    }
  },

  async cancelInstall() {
    installation?.abort();
  },

  async chooseExisting() {
    const paths = { ffmpeg: '', ffprobe: '' };
    for (const binary of BINARY_NAMES) {
      const path = await pickFile({
        title: `Select ${binary}`,
        defaultPath: paths.ffmpeg || undefined,
        properties: ['openFile'],
      });
      if (!path) return undefined;
      paths[binary] = path;
    }
    return ffmpegHandlers.setPaths(paths);
  },
};
