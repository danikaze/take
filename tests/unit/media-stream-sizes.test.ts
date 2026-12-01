import { utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { expect, it, vi } from 'vitest';

import { createStreamSizeReader } from '@main/media-stream-sizes';

import { createTempDir } from './helpers/temp-dir';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

it('shares and replays progress, then caches totals until the file changes', async () => {
  const path = join(await createTempDir('stream-sizes'), 'media.mkv');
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
  const read = createStreamSizeReader(scan, onProgress);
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

  await utimes(path, new Date(0), new Date(0));
  await expect(read(path, reopened.signal, false)).resolves.toBeUndefined();
  expect(scan).toHaveBeenCalledTimes(1);
  await expect(read(path, reopened.signal)).resolves.toEqual({ 0: 150, 1: 48 });
  expect(scan).toHaveBeenCalledTimes(2);
});

it('discards a scan completed after the file was modified', async () => {
  const path = join(await createTempDir('stream-sizes'), 'media.mkv');
  await writeFile(path, 'fixture');
  const pending = deferred<{ 0: number }>();
  const started = deferred<void>();
  const scan = vi.fn<Parameters<typeof createStreamSizeReader>[0]>();
  scan.mockImplementationOnce(async () => {
    started.resolve();
    return pending.promise;
  });
  scan.mockResolvedValue({ 0: 200 });
  const read = createStreamSizeReader(scan, () => {});
  const { signal } = new AbortController();
  const first = read(path, signal);
  await started.promise;
  await writeFile(path, 'updated media');
  pending.resolve({ 0: 120 });
  await expect(first).resolves.toBeUndefined();
  await expect(read(path, signal)).resolves.toEqual({ 0: 200 });
});
