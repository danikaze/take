import { randomUUID } from 'node:crypto';
import { access, mkdir, readdir, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { createAudioProxies } from '@main/audio-proxies';
import { AUDIO_PROXY_FORMATS, FfmpegError } from '@main/ffmpeg';
import type {
  TranscodeAudioProxyOptions,
  TranscodeAudioProxyResult,
} from '@main/ffmpeg';
import { createMediaCache, mediaFileKey } from '@main/media-cache';
import type { AudioProxyProgress } from '@shared/api';

import { createTempDir, tempRoot } from '../helpers/temp-dir';

/** Whether a file exists. */
const exists = (file: string): Promise<boolean> =>
  access(file).then(
    () => true,
    () => false
  );

/** One call the fake transcode received, settled by the test. */
type PendingTranscode = {
  /** The stream asked for. */
  streamIndex: number;
  /** Where the proxy goes, without extension. */
  outputStem: string;
  /** The call's options (its signal, its progress callback). */
  options: TranscodeAudioProxyOptions;
  /** Writes the proxy file (without resolving the call yet). */
  write: () => Promise<void>;
  /** Resolves the call with the written proxy, synchronously. */
  resolveWritten: () => void;
  /** Writes the proxy file and resolves the call with it. */
  succeed: () => Promise<void>;
  /** Resolves the call with a failure. */
  fail: () => void;
};

/**
 * A stand-in for layer A's `transcodeAudioProxy` that hangs until the test
 * settles it — and, like the real one, rejects `cancelled` on an abort.
 */
function createFakeTranscode() {
  const calls: PendingTranscode[] = [];
  const transcode = (
    _binaries: { ffmpeg: string },
    _path: string,
    streamIndex: number,
    outputStem: string,
    options: TranscodeAudioProxyOptions = {}
  ): Promise<TranscodeAudioProxyResult> =>
    new Promise((resolve, reject) => {
      options.signal?.addEventListener('abort', () =>
        reject(new FfmpegError('cancelled', 'cancelled'))
      );
      const format = AUDIO_PROXY_FORMATS[0]!;
      const file = `${outputStem}.${format.extension}`;
      const write = (): Promise<void> => writeFile(file, 'opus');
      const resolveWritten = (): void =>
        resolve({ ok: true, value: { path: file, format } });
      calls.push({
        streamIndex,
        outputStem,
        options,
        write,
        resolveWritten,
        succeed: async () => {
          await write();
          resolveWritten();
        },
        fail: () =>
          resolve({ ok: false, error: { kind: 'failed', message: 'boom' } }),
      });
    });
  return { calls, transcode };
}

/** Leaves a conversion running, its eventual cancellation handled. */
const inBackground = (conversion: Promise<unknown>): void => {
  conversion.catch(() => undefined);
};

/** Lets pending promise callbacks (the store's `mkdir`) run. */
const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 20));

/** Waits until the fake received `count` calls. */
async function callsReach(
  calls: readonly unknown[],
  count: number
): Promise<void> {
  for (let tries = 0; calls.length < count && tries < 100; tries++) {
    await settle();
  }
  expect(calls).toHaveLength(count);
}

/** A store over a fresh temp root, with the fake transcode. */
async function setUp() {
  const root = await createTempDir('proxies');
  const progress: AudioProxyProgress[] = [];
  const fake = createFakeTranscode();
  const proxies = createAudioProxies({
    root,
    transcode: fake.transcode,
    onProgress: (entry) => progress.push(entry),
  });
  return { root, progress, proxies, ...fake };
}

describe('createAudioProxies', () => {
  it('restores converted audio across launches and keeps playback available after eviction', async () => {
    const root = await createTempDir('cached-proxies');
    const source = path.join(root, 'film.mkv');
    await writeFile(source, 'media');
    const config = {
      folder: path.join(root, 'cache'),
      maxBytes: 12,
      maxAgeMs: 60_000,
      maxFiles: 1,
    };
    const createCache = () =>
      createMediaCache(() => config, 'stream-sizes-v1.json');
    const { calls, transcode } = createFakeTranscode();
    const first = createAudioProxies({ root, transcode, cache: createCache() });
    const pending = first.prepare('/bin/ffmpeg', source, 1);
    await callsReach(calls, 1);
    await calls[0]!.succeed();
    const converted = await pending;
    expect(converted.ok).toBe(true);
    await first.dispose();
    if (converted.ok) expect(await exists(converted.value.path)).toBe(false);

    const cache = createCache();
    const reopened = createAudioProxies({
      root,
      cache,
      transcode: () => {
        throw new Error('Expected a cache hit');
      },
    });
    const restored = await reopened.prepare(undefined, source, 1);
    await expect(reopened.prepare(undefined, source, 2)).rejects.toMatchObject({
      kind: 'cancelled',
      message: 'No cached audio proxy',
    });
    expect(restored).toMatchObject({
      ok: true,
      value: {
        elapsed: 0,
        mimeType: 'audio/webm',
        size: 4,
      },
    });
    const key = (await mediaFileKey(source))!;
    await cache.write(key, '{"1":4}');
    await expect(cache.read(key)).resolves.toBe('{"1":4}');
    config.maxBytes = 8;
    await cache.prune();
    await expect(cache.read(key)).resolves.toBeUndefined();
    await expect(
      cache.restoreAudio(
        key,
        'audio-proxy-v1-1.webm',
        path.join(root, 'evicted.webm')
      )
    ).resolves.toBeUndefined();
    if (restored.ok) expect(await exists(restored.value.path)).toBe(true);
    await reopened.dispose();
  });

  it('converts once, then serves the cached proxy by id', async () => {
    const { progress, proxies, calls } = await setUp();
    const first = proxies.prepare('/bin/ffmpeg', '/media/film.mkv', 1);
    await callsReach(calls, 1);
    calls[0]!.options.onProgress?.(1500);
    await calls[0]!.succeed();
    const result = await first;
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.mimeType).toBe('audio/webm');
    expect(result.value.size).toBe(4);
    expect(proxies.lookup(result.value.id)).toEqual(result.value);
    expect(progress).toEqual([
      { path: '/media/film.mkv', streamIndex: 1, outTime: 1500 },
    ]);

    const again = await proxies.prepare('/bin/ffmpeg', '/media/film.mkv', 1);
    expect(again).toEqual(result);
    expect(calls).toHaveLength(1);
  });

  it('joins a conversion already in flight for the same stream', async () => {
    const { proxies, calls } = await setUp();
    const first = proxies.prepare('/bin/ffmpeg', '/media/film.mkv', 2);
    const second = proxies.prepare('/bin/ffmpeg', '/media/film.mkv', 2);
    await callsReach(calls, 1);
    await calls[0]!.succeed();
    expect(await second).toEqual(await first);
    expect(calls).toHaveLength(1);
  });

  it('keeps streams and files apart', async () => {
    const { proxies, calls } = await setUp();
    inBackground(proxies.prepare('/bin/ffmpeg', '/media/film.mkv', 1));
    inBackground(proxies.prepare('/bin/ffmpeg', '/media/film.mkv', 2));
    inBackground(proxies.prepare('/bin/ffmpeg', '/media/other.mkv', 1));
    await callsReach(calls, 3);
    // Started concurrently: the order they reach ffmpeg is the folder's race.
    expect(calls.map((call) => call.streamIndex).sort()).toEqual([1, 1, 2]);
    expect(new Set(calls.map((call) => call.outputStem)).size).toBe(3);
    proxies.cancel();
  });

  it('returns a failure without caching it, so the next ask retries', async () => {
    const { proxies, calls } = await setUp();
    const failing = proxies.prepare('/bin/ffmpeg', '/media/film.mkv', 1);
    await callsReach(calls, 1);
    calls[0]!.fail();
    expect(await failing).toMatchObject({
      ok: false,
      error: { kind: 'failed' },
    });
    inBackground(proxies.prepare('/bin/ffmpeg', '/media/film.mkv', 1));
    await callsReach(calls, 2);
    proxies.cancel();
  });

  it('cancels the conversions in flight, leaving ready proxies alone', async () => {
    const { proxies, calls } = await setUp();
    const ready = proxies.prepare('/bin/ffmpeg', '/media/film.mkv', 1);
    await callsReach(calls, 1);
    await calls[0]!.succeed();
    const proxy = await ready;

    const converting = proxies.prepare('/bin/ffmpeg', '/media/film.mkv', 2);
    await callsReach(calls, 2);
    proxies.cancel();
    await expect(converting).rejects.toMatchObject({ kind: 'cancelled' });
    expect(calls[1]!.options.signal?.aborted).toBe(true);
    expect(proxy.ok && proxies.lookup(proxy.value.id)).toBeTruthy();

    // Asking again after a cancellation starts over.
    inBackground(proxies.prepare('/bin/ffmpeg', '/media/film.mkv', 2));
    await callsReach(calls, 3);
    proxies.cancel();
  });

  it('deletes a proxy that finished right as it was cancelled', async () => {
    const { proxies, calls } = await setUp();
    const converting = proxies.prepare('/bin/ffmpeg', '/media/film.mkv', 1);
    await callsReach(calls, 1);
    const call = calls[0]!;
    await call.write();
    // ffmpeg finished, and the cancel lands before the store hears back:
    // the fake's reject is then a no-op, so the proxy arrives — unwanted.
    call.resolveWritten();
    proxies.cancel();
    await expect(converting).rejects.toMatchObject({ kind: 'cancelled' });
    expect(await exists(`${call.outputStem}.webm`)).toBe(false);
  });

  it('clears: cancels, deletes every proxy and forgets its id', async () => {
    const { proxies, calls } = await setUp();
    const ready = proxies.prepare('/bin/ffmpeg', '/media/film.mkv', 1);
    await callsReach(calls, 1);
    await calls[0]!.succeed();
    const result = await ready;
    if (!result.ok) throw new Error('expected a proxy');
    expect(await exists(result.value.path)).toBe(true);

    await proxies.clear();
    expect(await exists(result.value.path)).toBe(false);
    expect(proxies.lookup(result.value.id)).toBeUndefined();
  });

  it('writes into its own launch folder, which dispose deletes', async () => {
    const { root, proxies, calls } = await setUp();
    const ready = proxies.prepare('/bin/ffmpeg', '/media/film.mkv', 1);
    await callsReach(calls, 1);
    await calls[0]!.succeed();
    await ready;
    const folders = await readdir(root);
    expect(folders).toHaveLength(1);
    expect(path.dirname(calls[0]!.outputStem)).toBe(
      path.join(root, folders[0]!)
    );

    await proxies.dispose();
    expect(await readdir(root)).toEqual([]);
  });

  it('disposes mid-conversion: cancels it, waits for it to settle, then deletes the folder', async () => {
    const { root, proxies, calls } = await setUp();
    const converting = proxies.prepare('/bin/ffmpeg', '/media/film.mkv', 1);
    converting.catch(() => undefined);
    await callsReach(calls, 1);
    // A partial output, as ffmpeg leaves it until its kill completes.
    await calls[0]!.write();

    await proxies.dispose();
    await expect(converting).rejects.toMatchObject({ kind: 'cancelled' });
    expect(calls[0]!.options.signal?.aborted).toBe(true);
    expect(await readdir(root)).toEqual([]);
  });

  it('sweeps other launches’ old folders — not fresh proxies, not foreign names', async () => {
    const { root, proxies } = await setUp();
    const old = randomUUID();
    const fresh = randomUUID();
    await mkdir(path.join(root, old));
    await writeFile(path.join(root, old, 'proxy.webm'), 'opus');
    await mkdir(path.join(root, fresh));
    await writeFile(path.join(root, fresh, 'proxy.webm'), 'opus');
    await mkdir(path.join(root, 'not-a-launch'));
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60_000);
    await utimes(path.join(root, old), twoDaysAgo, twoDaysAgo);
    await utimes(path.join(root, 'not-a-launch'), twoDaysAgo, twoDaysAgo);

    expect(await proxies.sweep(24 * 60 * 60_000)).toEqual([old]);
    expect((await readdir(root)).sort()).toEqual(
      [fresh, 'not-a-launch'].sort()
    );
  });

  it('sweeps an empty launch folder whatever its age — what quitting leaves on Windows', async () => {
    const { root, proxies } = await setUp();
    const empty = randomUUID();
    await mkdir(path.join(root, empty));

    expect(await proxies.sweep(24 * 60 * 60_000)).toEqual([empty]);
    expect(await readdir(root)).toEqual([]);
  });

  it('sweeps nothing when the root does not exist yet', async () => {
    const proxies = createAudioProxies({
      root: path.join(tempRoot(), 'no-such-root'),
    });
    expect(await proxies.sweep(0)).toEqual([]);
  });
});
