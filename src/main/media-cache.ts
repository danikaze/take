import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import {
  copyFile,
  lstat,
  mkdir,
  readFile,
  readdir,
  rename,
  rmdir,
  stat,
  unlink,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';

import { log } from '@main/logs';
import type { WaveformChannels } from '@shared/media';

const MEDIA_KEY = /^[a-f0-9]{64}$/u;
const DAY_MS = 86_400_000;
const AUDIO_PROXY_NAME = /^audio-proxy-v1-[0-9]+\.(?:webm|m4a)$/u;
const MEDIA_INFO_NAME = 'media-info-v1.json';
// Older range files are still eligible for cache pruning.
const WAVEFORM_NAME =
  /^waveform-(?:v2-stream-[0-9]+|v1-stream-[0-9]+-(?:mono|stereo)(?:-[0-9]+-[0-9]+)?)\.bin$/u;

function waveformFilename(streamIndex: number): string {
  return `waveform-v2-stream-${streamIndex}.bin`;
}

function ignoreMissing(error: NodeJS.ErrnoException): undefined {
  if (error.code !== 'ENOENT') throw error;
  return undefined;
}

export async function mediaFileKey(path: string): Promise<string | undefined> {
  const info = await stat(path, { bigint: true }).catch(() => undefined);
  if (!info?.isFile()) return undefined;
  return createHash('sha256')
    .update(`${info.dev}:${info.ino}:${info.size}:${info.mtimeNs}`)
    .digest('hex');
}

type CacheOptions = {
  folder: string;
  maxBytes: number;
  maxAgeMs: number;
  maxFiles: number;
};

/** Stores versioned results per source. Entry mtimes record last use. */
export function createMediaCache(
  options: () => CacheOptions,
  filename: string
) {
  let pending = Promise.resolve();

  function enqueue<T>(operation: (config: CacheOptions) => Promise<T>) {
    const result = pending
      .then(() => operation(options()))
      .catch(() => undefined);
    pending = result.then(() => undefined);
    return result;
  }

  async function readEntries(config: CacheOptions) {
    const root = await lstat(config.folder).catch(ignoreMissing);
    if (!root?.isDirectory()) return [];
    const folders =
      (await readdir(config.folder, { withFileTypes: true }).catch(
        ignoreMissing
      )) ?? [];
    const entries = [];
    for (const folder of folders) {
      if (!folder.isDirectory() || !MEDIA_KEY.test(folder.name)) continue;
      const directory = join(config.folder, folder.name);
      const names = (await readdir(directory).catch(ignoreMissing)) ?? [];
      const files = [];
      let bytes = 0;
      let lastUsed = 0;
      for (const name of names) {
        if (
          name !== filename &&
          name !== MEDIA_INFO_NAME &&
          !AUDIO_PROXY_NAME.test(name) &&
          !WAVEFORM_NAME.test(name)
        )
          continue;
        const path = join(directory, name);
        const info = await lstat(path).catch(ignoreMissing);
        if (!info?.isFile()) continue;
        files.push(path);
        bytes += info.size;
        lastUsed = Math.max(lastUsed, info.mtimeMs);
      }
      if (files.length)
        entries.push({ key: folder.name, directory, files, bytes, lastUsed });
    }
    return entries;
  }

  async function usage(config: CacheOptions) {
    const entries = await readEntries(config);
    return entries.reduce((bytes, entry) => bytes + entry.bytes, 0);
  }

  async function removeEntry(entry: { directory: string; files: string[] }) {
    const removals = await Promise.allSettled(
      entry.files.map((path) => unlink(path))
    );
    await rmdir(entry.directory).catch(() => undefined);
    const removed = removals.some((result) => result.status === 'fulfilled');
    const cleared = removals.every(
      (result) =>
        result.status === 'fulfilled' || result.reason?.code === 'ENOENT'
    );
    if (removed && cleared) {
      log.info(`Removed media cache entry ${entry.directory}`);
    }
  }

  async function prune(config: CacheOptions, keep?: string) {
    if (!config.maxAgeMs && !config.maxFiles && !config.maxBytes) return;
    const entries = await readEntries(config);
    entries.sort(
      (a, b) =>
        Number(b.key === keep) - Number(a.key === keep) ||
        b.lastUsed - a.lastUsed
    );
    let bytes = 0;
    let files = 0;
    const cutoff = Date.now() - config.maxAgeMs;
    for (const entry of entries) {
      if (
        (!config.maxAgeMs || entry.lastUsed >= cutoff) &&
        (!config.maxFiles || files < config.maxFiles) &&
        (!config.maxBytes || bytes + entry.bytes <= config.maxBytes)
      ) {
        bytes += entry.bytes;
        files++;
        continue;
      }
      await removeEntry(entry);
    }
  }

  async function readEntry<T>(
    config: CacheOptions,
    key: string,
    name: string,
    read: (path: string) => Promise<T>
  ) {
    await prune(config);
    const directory = join(config.folder, key);
    if (!(await lstat(directory)).isDirectory()) return undefined;
    const path = join(directory, name);
    if (!(await lstat(path)).isFile()) return undefined;
    const value = await read(path);
    const now = new Date();
    await utimes(path, now, now).catch(() => undefined);
    return value;
  }

  async function writeEntry(
    config: CacheOptions,
    key: string,
    name: string,
    size: number,
    write: (path: string) => Promise<void>
  ) {
    if (config.maxBytes && size > config.maxBytes) return;
    const directory = join(config.folder, key);
    await mkdir(directory, { recursive: true });
    if (!(await lstat(directory)).isDirectory()) return;
    const temporary = join(directory, `${name}.${randomUUID()}.tmp`);
    try {
      await write(temporary);
      await rename(temporary, join(directory, name));
    } finally {
      await unlink(temporary).catch(() => undefined);
    }
    await prune(config, key);
  }

  return {
    read(key: string) {
      return enqueue((config) =>
        readEntry(config, key, filename, (path) => readFile(path, 'utf8'))
      );
    },
    write(key: string, contents: string) {
      return enqueue((config) =>
        writeEntry(config, key, filename, Buffer.byteLength(contents), (path) =>
          writeFile(path, contents, { flag: 'wx' })
        )
      );
    },
    readMediaInfo(key: string): Promise<unknown> {
      return enqueue((config) =>
        readEntry(
          config,
          key,
          MEDIA_INFO_NAME,
          async (path): Promise<unknown> =>
            JSON.parse(await readFile(path, 'utf8'))
        )
      );
    },
    writeMediaInfo(key: string, json: string) {
      return enqueue((config) =>
        writeEntry(
          config,
          key,
          MEDIA_INFO_NAME,
          Buffer.byteLength(json),
          (path) => writeFile(path, json, { flag: 'wx' })
        )
      );
    },
    readWaveform(key: string, streamIndex: number, channels: WaveformChannels) {
      return enqueue((config) =>
        readEntry(config, key, waveformFilename(streamIndex), async (path) => {
          const bytes = await readFile(path);
          const peaks = bytes.subarray(1);
          return bytes[0] === channels &&
            peaks.length &&
            peaks.length % channels === 0
            ? new Uint8Array(peaks)
            : undefined;
        })
      );
    },
    writeWaveform(
      key: string,
      streamIndex: number,
      channels: WaveformChannels,
      peaks: Uint8Array
    ) {
      return enqueue(async (config) => {
        if (!peaks.length || peaks.length % channels !== 0) return;
        const bytes = new Uint8Array(peaks.length + 1);
        bytes[0] = channels;
        bytes.set(peaks, 1);
        await writeEntry(
          config,
          key,
          waveformFilename(streamIndex),
          bytes.byteLength,
          (path) => writeFile(path, bytes, { flag: 'wx' })
        );
      });
    },
    restoreAudio(key: string, name: string, destination: string) {
      return enqueue(async (config) => {
        if (!AUDIO_PROXY_NAME.test(name)) return undefined;
        return readEntry(config, key, name, async (path) => {
          if (!(await stat(path)).size) return undefined;
          await copyFile(path, destination, constants.COPYFILE_FICLONE);
          return true;
        });
      });
    },
    storeAudio(key: string, name: string, source: string, size: number) {
      return enqueue(async (config) => {
        if (!AUDIO_PROXY_NAME.test(name) || !size) return;
        await writeEntry(config, key, name, size, (path) =>
          copyFile(
            source,
            path,
            constants.COPYFILE_FICLONE | constants.COPYFILE_EXCL
          )
        );
      });
    },
    prune: () => enqueue(prune),
    usage: () => enqueue(usage),
    clear: () => {
      const config = options();
      return enqueue(async () => {
        for (const entry of await readEntries(config)) {
          await removeEntry(entry);
        }
        return usage(config);
      });
    },
  };
}

export function cacheAgeToMilliseconds(days: number): number {
  return days * DAY_MS;
}
