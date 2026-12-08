import { mkdir, readFile, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { expect, it } from 'vitest';

import { createMediaCache } from '@main/media-cache';

import { createTempDir } from './helpers/temp-dir';

it('persists raw waveform peaks by stream within the shared budget', async () => {
  const folder = await createTempDir('waveform-cache');
  const config = { folder, maxBytes: 15, maxAgeMs: 60_000, maxFiles: 1 };
  const createCache = () =>
    createMediaCache(() => config, 'stream-sizes-v1.json');
  const key = 'a'.repeat(64);
  const mono = Uint8Array.of(0, 255);
  const stereo = Uint8Array.of(0, 255, 128, 64);
  const cache = createCache();
  await cache.write(key, '{"1":4}');
  await cache.writeWaveform(key, 2, 1, mono);
  await cache.writeWaveform(key, 1, 2, stereo);

  const reopened = createCache();
  const stereoPath = join(folder, key, 'waveform-v2-stream-1.bin');
  await expect(readFile(stereoPath)).resolves.toEqual(
    Buffer.from([2, ...stereo])
  );
  await expect(reopened.readWaveform(key, 2, 1)).resolves.toEqual(mono);
  await expect(reopened.readWaveform(key, 1, 1)).resolves.toBeUndefined();
  await expect(reopened.readWaveform(key, 1, 2)).resolves.toEqual(stereo);
  await expect(reopened.readWaveform(key, 2, 2)).resolves.toBeUndefined();

  config.maxBytes = 14;
  await reopened.prune();
  await expect(reopened.read(key)).resolves.toBeUndefined();
  await expect(reopened.readWaveform(key, 1, 2)).resolves.toBeUndefined();

  await reopened.writeWaveform(key, 1, 2, stereo);
  await writeFile(stereoPath, Uint8Array.of(2, 128));
  await expect(reopened.readWaveform(key, 1, 2)).resolves.toBeUndefined();

  await writeFile(join(folder, key, 'waveform-v1-stream-1-stereo.bin'), stereo);
  await expect(reopened.readWaveform(key, 1, 2)).resolves.toBeUndefined();
});

it('evicts cached media by count, total bytes, and time since last use', async () => {
  const folder = await createTempDir('media-cache');
  const filename = 'stream-sizes-v1.json';
  const config = { folder, maxBytes: 6, maxAgeMs: 0, maxFiles: 2 };
  const cache = createMediaCache(() => config, filename);
  const first = 'a'.repeat(64);
  const second = 'b'.repeat(64);
  const third = 'c'.repeat(64);
  await cache.write(first, 'abc');
  const earlier = new Date(Date.now() - 120_000);
  await utimes(join(folder, first, filename), earlier, earlier);
  await cache.write(second, 'def');
  await cache.write(third, 'ghi');

  await expect(cache.read(first)).resolves.toBeUndefined();
  await expect(cache.read(second)).resolves.toBe('def');
  await expect(cache.read(third)).resolves.toBe('ghi');

  config.maxBytes = 3;
  config.maxFiles = 0;
  await utimes(join(folder, second, filename), earlier, earlier);
  await cache.prune();
  await expect(cache.read(second)).resolves.toBeUndefined();
  await expect(cache.read(third)).resolves.toBe('ghi');

  config.maxAgeMs = 60_000;
  const expired = new Date(Date.now() - 120_000);
  await utimes(join(folder, third, filename), expired, expired);
  await expect(cache.read(third)).resolves.toBeUndefined();
});

it('measures and clears only records governed by the media cache budget', async () => {
  const root = await createTempDir('cache-usage');
  const folder = join(root, 'take-media');
  const subtitles = join(root, 'opensubtitles');
  const cache = createMediaCache(
    () => ({ folder, maxBytes: 0, maxAgeMs: 0, maxFiles: 0 }),
    'stream-sizes-v1.json'
  );
  const key = 'a'.repeat(64);
  const subtitle = join(subtitles, '123 - Movie.srt');
  const unrelated = join(folder, key, 'unrelated.txt');

  await expect(cache.usage()).resolves.toBe(0);
  await mkdir(subtitles);
  await writeFile(subtitle, 'subtitle');
  await cache.write(key, 'abc');
  await cache.writeMediaInfo(key, '{}');
  await cache.write('b'.repeat(64), 'more');
  await writeFile(unrelated, 'other data');
  const writing = cache.writeWaveform(key, 0, 1, Uint8Array.of(0, 255));
  await expect(cache.usage()).resolves.toBe(12);
  await writing;

  await expect(cache.clear()).resolves.toBe(0);
  await expect(cache.usage()).resolves.toBe(0);
  await expect(cache.read(key)).resolves.toBeUndefined();
  await expect(readFile(subtitle, 'utf8')).resolves.toBe('subtitle');
  await expect(readFile(unrelated, 'utf8')).resolves.toBe('other data');
});
