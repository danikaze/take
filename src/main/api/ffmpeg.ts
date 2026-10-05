import { createBinaryResolver } from '@main/binaries';
import type { BinaryResolver } from '@main/binaries';
import { log } from '@main/logs';
import { readSetting, writeSetting } from '@main/settings';
import { BINARY_NAMES, isBinaryPaths } from '@shared/api';
import type { AppApi, FfmpegStatus } from '@shared/api';

import { emitApiEvent } from './events';

/**
 * The one binary resolver of the process (see `src/main/binaries`), created
 * on first use — like the job manager — over main's settings module, and
 * forwarding every change to the renderer as the `ffmpeg.statusChanged`
 * push event (roadmap 4.5). Creation kicks off the launch resolution at
 * once, so the snapshot is usually ready before the renderer asks.
 */
let resolver: BinaryResolver | undefined;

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
    readPaths: () => ({
      ffmpeg: readSetting('ffmpegPath'),
      ffprobe: readSetting('ffprobePath'),
    }),
    writePaths: ({ ffmpeg, ffprobe }) => {
      writeSetting('ffmpegPath', ffmpeg);
      writeSetting('ffprobePath', ffprobe);
    },
  });
  resolver.on('changed', (status) => {
    logStatus(status);
    emitApiEvent('ffmpeg.statusChanged', status);
  });
  void resolver.resolve();
  return resolver;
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
};
