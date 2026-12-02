import { rename, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { expect, it, vi } from 'vitest';

import { createMediaCache } from '@main/media-cache';
import { createStreamSizeReader } from '@main/media-stream-sizes';

import { createTempDir } from './helpers/temp-dir';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

function streamSizeCache(folder: string) {
  return createMediaCache(
    () => ({ folder, maxBytes: 2048, maxAgeMs: 60_000, maxFiles: 10 }),
    'stream-sizes-v1.json'
  );
}

it('shares and replays progress, then caches totals until the file changes', async () => {
  const directory = await createTempDir('stream-sizes');
  const path = join(directory, 'media.mkv');
  const cacheFolder = join(directory, '.cache');
  await writeFile(path, 'fixture');
  const partial = { 0: 80 };
  const totals = { 0: 120, 1: 48 };
  const pending = deferred<typeof totals>();
  const started = deferred<void>();
  const joined = deferred<void>();
  const scan = vi.fn<Parameters<typeof createStreamSizeReader>[0]>();
  scan.mockImplementationOnce(async (_path, _signal, report) => {
    report(partial);
    started.resolve();
    return pending.promise;
  });
  scan.mockResolvedValue({ 0: 150, 1: 48 });
  let broadcasts = 0;
  const onProgress = vi.fn<Parameters<typeof createStreamSizeReader>[1]>(
    (_path, sizes) => {
      if (sizes === partial && ++broadcasts === 2) joined.resolve();
    }
  );
  const read = createStreamSizeReader(
    scan,
    onProgress,
    streamSizeCache(cacheFolder)
  );
  const open = new AbortController();

  await expect(read(path, open.signal, false)).resolves.toBeUndefined();
  expect(scan).not.toHaveBeenCalled();
  const first = read(path, open.signal);
  await started.promise;
  expect(onProgress).toHaveBeenLastCalledWith(path, partial);
  const second = read(path, open.signal);
  await joined.promise;
  expect(scan).toHaveBeenCalledTimes(1);
  pending.resolve(totals);
  await expect(Promise.all([first, second])).resolves.toEqual([totals, totals]);

  open.abort();
  const reopened = new AbortController();
  await expect(read(path, reopened.signal, false)).resolves.toEqual(totals);
  expect(scan).toHaveBeenCalledTimes(1);

  const renamed = join(directory, 'renamed.mkv');
  await rename(path, renamed);
  const readAfterRestart = createStreamSizeReader(
    scan,
    onProgress,
    streamSizeCache(cacheFolder)
  );
  await expect(
    readAfterRestart(renamed, reopened.signal, false)
  ).resolves.toEqual(totals);
  await utimes(renamed, new Date(0), new Date(0));
  await expect(
    readAfterRestart(renamed, reopened.signal, false)
  ).resolves.toBeUndefined();
  expect(scan).toHaveBeenCalledTimes(1);
  await expect(readAfterRestart(renamed, reopened.signal)).resolves.toEqual({
    0: 150,
    1: 48,
  });
  expect(scan).toHaveBeenCalledTimes(2);
});

it('discards a scan completed after the file was modified', async () => {
  const directory = await createTempDir('stream-sizes');
  const path = join(directory, 'media.mkv');
  await writeFile(path, 'fixture');
  const pending = deferred<{ 0: number }>();
  const started = deferred<void>();
  const scan = vi.fn<Parameters<typeof createStreamSizeReader>[0]>();
  scan.mockImplementationOnce(async () => {
    started.resolve();
    return pending.promise;
  });
  scan.mockResolvedValue({ 0: 200 });
  const read = createStreamSizeReader(
    scan,
    () => {},
    streamSizeCache(join(directory, '.cache'))
  );
  const { signal } = new AbortController();
  const first = read(path, signal);
  await started.promise;
  await writeFile(path, 'updated media');
  pending.resolve({ 0: 120 });
  await expect(first).resolves.toBeUndefined();
  await expect(read(path, signal)).resolves.toEqual({ 0: 200 });
});
