import { randomUUID } from 'node:crypto';
import { mkdir, readdir, rm, rmdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

import {
  AUDIO_PROXY_FORMATS,
  FfmpegError,
  transcodeAudioProxy,
} from '@main/ffmpeg';
import type { QueryError, TranscodeAudioProxyOptions } from '@main/ffmpeg';
import { log } from '@main/logs';
import { mediaFileKey } from '@main/media-cache';
import type { createMediaCache } from '@main/media-cache';
import type { AudioProxyProgress } from '@shared/api';
import type { Waveform } from '@shared/media';
import type { Bytes, Milliseconds } from '@shared/types';

/** A converted audio proxy, ready to be served. */
export type AudioProxy = {
  /** Its random id — what its `take-media://proxy/<id>` URL names. */
  id: string;
  /** Absolute path of the proxy file. */
  path: string;
  /** The MIME type it is served with (its format's). */
  mimeType: string;
  /** The proxy file's size. */
  size: Bytes;
  /** How long the conversion took. */
  elapsed: Milliseconds;
};

/** Result of {@link AudioProxies.prepare}. */
export type PrepareAudioProxyResult =
  | {
      /** Discriminant. */
      ok: true;
      /** The proxy, converted now or earlier. */
      value: AudioProxy;
      /** Peaks collected during this conversion. */
      waveform?: Waveform;
    }
  | {
      /** Discriminant. */
      ok: false;
      /** Why the track could not be converted. */
      error: QueryError;
    };

/** The store of the open file's audio proxies (see {@link createAudioProxies}). */
export type AudioProxies = {
  /**
   * The proxy of one audio stream: the cached one at once, the conversion
   * in flight joined, or a new conversion started. A cancellation
   * ({@link cancel}, {@link clear}) rejects with the runner's `cancelled`
   * {@link FfmpegError}, like every query of layer A.
   *
   * @param ffmpeg - The resolved ffmpeg path, or undefined for cache-only reads.
   * @param path - Absolute path of the media file.
   * @param streamIndex - The audio stream's container index.
   * @param waveform - Collect peaks if a new conversion is needed.
   * @returns The proxy, or the classified failure.
   */
  prepare(
    ffmpeg: string | undefined,
    path: string,
    streamIndex: number,
    waveform?: TranscodeAudioProxyOptions['waveform']
  ): Promise<PrepareAudioProxyResult>;
  /**
   * The ready proxy an id names — what the media protocol serves.
   *
   * @param id - The id from the proxy's URL.
   * @returns The proxy, or `undefined` for an unknown (or deleted) id.
   */
  lookup(id: string): AudioProxy | undefined;
  /** Aborts every conversion in flight; ready proxies stay. */
  cancel(): void;
  /**
   * Aborts every conversion in flight and deletes every proxy — the open
   * file closed or was replaced.
   *
   * @returns Resolves once the files are deleted (failures are logged).
   */
  clear(): Promise<void>;
  /**
   * Aborts the conversions, waits until they settled — ffmpeg killed, its
   * partial output deleted — and deletes this launch's folder: for
   * quitting, which holds the app until this resolves. The deletion retries
   * a little: on Windows a file goes only once its last handle closed (the
   * caller closes its own — the streams serving the proxies — first).
   *
   * @returns Resolves once the folder is gone (a failure is logged).
   */
  dispose(): Promise<void>;
  /**
   * Deletes the folders OTHER launches left behind: an empty one at once,
   * one still holding proxies (a crash) once it is older than `maxAge` — so
   * never a running launch's proxies.
   *
   * @param maxAge - How old a non-empty folder must be to go.
   * @returns The names of the folders deleted.
   */
  sweep(maxAge: Milliseconds): Promise<string[]>;
};

/** Options of {@link createAudioProxies}. */
export type AudioProxiesOptions = {
  /**
   * The app's proxy folder (in the OS temp folder); each launch writes into
   * its own subfolder, created on the first conversion.
   */
  root: string;
  cache?: Pick<
    ReturnType<typeof createMediaCache>,
    'restoreAudio' | 'storeAudio'
  >;
  /** Called as each conversion advances — the adapter pushes it to the window. */
  onProgress?: (progress: AudioProxyProgress) => void;
  /** The conversion; layer A's `transcodeAudioProxy` by default (tests inject a fake). */
  transcode?: typeof transcodeAudioProxy;
  /** Id generator; `crypto.randomUUID` by default. */
  newId?: () => string;
  /** Clock; `Date.now` by default. */
  now?: () => number;
};

/**
 * How often {@link AudioProxies.dispose} retries deleting the folder, and
 * the base delay between tries (Node backs off linearly: 100, 200, … ms —
 * 1.5 s at most, while a handle being closed takes milliseconds).
 */
const DISPOSE_RETRIES = 5;

/** See {@link DISPOSE_RETRIES}. */
const DISPOSE_RETRY_DELAY: Milliseconds = 100;

/** The names of the launch folders — the only entries {@link AudioProxies.sweep} deletes. */
const LAUNCH_FOLDER =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A conversion in flight. */
type Conversion = {
  /** Aborts it. */
  controller: AbortController;
  /** Its outcome, shared by every caller asking for the same stream. */
  promise: Promise<PrepareAudioProxyResult>;
};

/**
 * Creates the store of the open file's AUDIO PROXIES — the Preview's way to
 * play a track Chromium can't decode (`isPreviewPlayableAudio`): each is a
 * temporary stereo copy of one audio stream, written by layer A's
 * `transcodeAudioProxy` into this launch's own folder under `root` and
 * cached per stream until {@link AudioProxies.clear} (the file closed or
 * was replaced). Stateful, `electron`-free (unit-tested): the adapter
 * (`src/main/api/media.ts`) owns the open file and calls in.
 *
 * @param options - The folder, the progress sink and the test seams.
 * @returns The store.
 * @example
 * ```ts
 * const proxies = createAudioProxies({ root: join(tmpdir(), 'take-media-tool', 'audio-proxies') });
 * const result = await proxies.prepare(ffmpeg, '/media/film.mkv', 1);
 * if (result.ok) serve(proxies.lookup(result.value.id));
 * ```
 */
export function createAudioProxies({
  root,
  cache,
  onProgress,
  transcode = transcodeAudioProxy,
  newId = randomUUID,
  now = Date.now,
}: AudioProxiesOptions): AudioProxies {
  const folderName = newId();
  const folder = join(root, folderName);
  /** Ready proxies by stream key. */
  const ready = new Map<string, AudioProxy>();
  /** Ready proxies by id, for the protocol. */
  const byId = new Map<string, AudioProxy>();
  /** Conversions in flight by stream key. */
  const converting = new Map<string, Conversion>();

  /** A stream's cache key: the file AND the index, so two files never mix. */
  const keyOf = (path: string, streamIndex: number): string =>
    JSON.stringify([path, streamIndex]);

  /** Deletes a file, logging (not throwing) a failure. */
  const remove = async (file: string): Promise<void> => {
    await rm(file, { force: true }).catch((error: unknown) => {
      log.warn(`Could not delete the audio proxy ${file}:`, error);
    });
  };

  const cacheFilename = (index: number, extension: string): string =>
    `audio-proxy-v1-${index}.${extension}`;

  /** Runs one conversion and records its proxy — unless it was cancelled meanwhile. */
  const convert = async (
    key: string,
    conversion: AbortController,
    ffmpeg: string | undefined,
    path: string,
    streamIndex: number,
    waveform?: TranscodeAudioProxyOptions['waveform']
  ): Promise<PrepareAudioProxyResult> => {
    const id = newId();
    const startedAt = now();
    const version = cache && (await mediaFileKey(path));
    await mkdir(folder, { recursive: true });
    if (cache && version) {
      for (const format of AUDIO_PROXY_FORMATS) {
        const restored = join(folder, `${id}.${format.extension}`);
        if (
          !(await cache.restoreAudio(
            version,
            cacheFilename(streamIndex, format.extension),
            restored
          ))
        ) {
          if (conversion.signal.aborted) break;
          continue;
        }
        const size = (await stat(restored)).size;
        if (
          (await mediaFileKey(path)) === version &&
          !conversion.signal.aborted
        ) {
          const proxy = {
            id,
            path: restored,
            mimeType: format.mimeType,
            size,
            elapsed: 0,
          };
          ready.set(key, proxy);
          byId.set(id, proxy);
          return { ok: true, value: proxy };
        }
        await remove(restored);
        break;
      }
    }
    if (conversion.signal.aborted)
      throw new FfmpegError('cancelled', 'The audio proxy was cancelled');
    if (ffmpeg === undefined) {
      throw new FfmpegError('cancelled', 'No cached audio proxy');
    }
    log.debug(
      `Converting audio stream #${streamIndex} of ${path} into a preview proxy`
    );
    const result = await transcode(
      { ffmpeg },
      path,
      streamIndex,
      join(folder, id),
      {
        signal: conversion.signal,
        waveform,
        onProgress: (outTime) => onProgress?.({ path, streamIndex, outTime }),
      }
    );
    if (conversion.signal.aborted) {
      // Cancelled right as ffmpeg finished: the proxy is no one's.
      if (result.ok) await remove(result.value.path);
      throw new FfmpegError('cancelled', 'The audio proxy was cancelled');
    }
    if (!result.ok) return result;
    const proxy: AudioProxy = {
      id,
      path: result.value.path,
      mimeType: result.value.format.mimeType,
      size: (await stat(result.value.path)).size,
      elapsed: now() - startedAt,
    };
    if (
      cache &&
      version &&
      !conversion.signal.aborted &&
      (await mediaFileKey(path)) === version
    ) {
      await cache.storeAudio(
        version,
        cacheFilename(streamIndex, result.value.format.extension),
        proxy.path,
        proxy.size
      );
    }
    if (conversion.signal.aborted) {
      await remove(proxy.path);
      throw new FfmpegError('cancelled', 'The audio proxy was cancelled');
    }
    ready.set(key, proxy);
    byId.set(id, proxy);
    log.info(
      `Converted audio stream #${streamIndex} of ${path} into a preview proxy in ${proxy.elapsed} ms: ${proxy.path} (${proxy.mimeType}, ${proxy.size} bytes)`
    );
    return { ok: true, value: proxy, waveform: result.value.waveform };
  };

  const cancel = (): void => {
    for (const { controller } of converting.values()) controller.abort();
    converting.clear();
  };

  return {
    prepare(ffmpeg, path, streamIndex, waveform) {
      const key = keyOf(path, streamIndex);
      const cached = ready.get(key);
      if (cached) return Promise.resolve({ ok: true, value: cached });
      const inFlight = converting.get(key);
      if (inFlight) return inFlight.promise;
      const controller = new AbortController();
      const promise = convert(
        key,
        controller,
        ffmpeg,
        path,
        streamIndex,
        waveform
      ).finally(() => {
        if (converting.get(key)?.controller !== controller) return;
        converting.delete(key);
      });
      converting.set(key, { controller, promise });
      return promise;
    },

    lookup(id) {
      return byId.get(id);
    },

    cancel,

    async clear() {
      cancel();
      const proxies = [...ready.values()];
      ready.clear();
      byId.clear();
      await Promise.all(proxies.map((proxy) => remove(proxy.path)));
    },

    async dispose() {
      const settling = [...converting.values()].map(({ promise }) => promise);
      cancel();
      ready.clear();
      byId.clear();
      await Promise.allSettled(settling);
      // Windows deletes an open file only once its last handle closes, and
      // its folder only after that: retry while the handles go.
      await rm(folder, {
        recursive: true,
        force: true,
        maxRetries: DISPOSE_RETRIES,
        retryDelay: DISPOSE_RETRY_DELAY,
      }).catch((error: unknown) => {
        log.warn(`Could not delete the audio proxy folder ${folder}:`, error);
      });
    },

    async sweep(maxAge) {
      const entries = await readdir(root, { withFileTypes: true }).catch(
        () => []
      );
      const deleted: string[] = [];
      for (const entry of entries) {
        if (
          !entry.isDirectory() ||
          entry.name === folderName ||
          !LAUNCH_FOLDER.test(entry.name)
        ) {
          continue;
        }
        const stale = join(root, entry.name);
        try {
          // An EMPTY folder goes whatever its age: what a quit whose cleanup
          // was cut short leaves (on Windows the folder outlives its last
          // file while anything still holds it). Even a running launch's is
          // safe to take: it re-creates its folder before every conversion.
          const removed = await rmdir(stale).then(
            () => true,
            () => false
          );
          if (removed) {
            deleted.push(entry.name);
            continue;
          }
          if (now() - (await stat(stale)).mtimeMs < maxAge) continue;
          await rm(stale, { recursive: true, force: true });
          deleted.push(entry.name);
        } catch (error) {
          log.debug(
            `Could not delete the old audio proxy folder ${stale}:`,
            error
          );
        }
      }
      return deleted;
    },
  };
}
