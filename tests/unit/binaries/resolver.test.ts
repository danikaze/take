import { describe, expect, it, vi } from 'vitest';

import { createBinaryResolver } from '@main/binaries';
import type { BinaryVersionResult } from '@main/ffmpeg';
import type { BinaryPaths, FfmpegStatus, SystemDetection } from '@shared/api';

const FFMPEG = '/opt/homebrew/bin/ffmpeg';
const FFPROBE = '/opt/homebrew/bin/ffprobe';
const OTHER_FFMPEG = '/usr/local/bin/ffmpeg';

const NONE: SystemDetection = { ffmpeg: [], ffprobe: [] };
const HOMEBREW: SystemDetection = {
  ffmpeg: [{ path: FFMPEG, version: '9.0.1' }],
  ffprobe: [{ path: FFPROBE, version: '9.0.1' }],
};

/** What the fake probe answers per path; unknown paths are `missing`. */
type ProbeTable = Record<string, BinaryVersionResult>;

const ok = (
  name: 'ffmpeg' | 'ffprobe',
  version = '9.0.1'
): BinaryVersionResult => ({ ok: true, value: { name, version } });

const HOMEBREW_PROBES: ProbeTable = {
  [FFMPEG]: ok('ffmpeg'),
  [FFPROBE]: ok('ffprobe'),
  [OTHER_FFMPEG]: ok('ffmpeg', '7.1'),
};

/** A resolver over an in-memory settings store and table-driven fakes. */
function setup({
  paths = { ffmpeg: '', ffprobe: '' },
  probes = HOMEBREW_PROBES,
  detection = HOMEBREW,
}: {
  paths?: BinaryPaths;
  probes?: ProbeTable;
  detection?: SystemDetection;
} = {}) {
  const store = { ...paths };
  const probe = vi.fn(
    async (path: string): Promise<BinaryVersionResult> =>
      probes[path] ?? {
        ok: false,
        error: { kind: 'missing', message: `${path}: ENOENT` },
      }
  );
  const detect = vi.fn(async () => detection);
  const writePaths = vi.fn((next: BinaryPaths) => {
    Object.assign(store, next);
  });
  const changes: FfmpegStatus[] = [];
  const resolver = createBinaryResolver({
    readPaths: () => ({ ...store }),
    writePaths,
    probe,
    detect,
  });
  resolver.on('changed', (status) => changes.push(status));
  return { resolver, store, probe, detect, writePaths, changes };
}

describe('createBinaryResolver', () => {
  describe('resolve', () => {
    it('probes configured paths and reports them as configured, without detecting', async () => {
      const { resolver, detect, changes } = setup({
        paths: { ffmpeg: FFMPEG, ffprobe: FFPROBE },
      });
      const status = await resolver.resolve();
      expect(status).toEqual({
        ffmpeg: { source: 'configured', path: FFMPEG, version: '9.0.1' },
        ffprobe: { source: 'configured', path: FFPROBE, version: '9.0.1' },
      });
      expect(detect).not.toHaveBeenCalled();
      expect(changes).toEqual([status]);
    });

    it('keeps a configured path that fails its probe, with the error — no fallback', async () => {
      const { resolver, detect } = setup({
        paths: { ffmpeg: '/gone/ffmpeg', ffprobe: FFPROBE },
      });
      const status = await resolver.resolve();
      expect(status.ffmpeg).toEqual({
        source: 'configured',
        path: '/gone/ffmpeg',
        error: { kind: 'missing', message: '/gone/ffmpeg: ENOENT' },
      });
      expect(status.ffprobe.version).toBe('9.0.1');
      expect(detect).not.toHaveBeenCalled();
    });

    it('rejects a configured path that is the other binary as wrong-binary', async () => {
      const { resolver } = setup({
        paths: { ffmpeg: FFPROBE, ffprobe: FFPROBE },
      });
      const status = await resolver.resolve();
      expect(status.ffmpeg.error?.kind).toBe('wrong-binary');
      expect(status.ffmpeg.version).toBeUndefined();
      expect(status.ffprobe.version).toBe('9.0.1');
    });

    it('falls back to the first detected candidate while a path is unconfigured', async () => {
      const { resolver, detect } = setup({
        paths: { ffmpeg: '', ffprobe: FFPROBE },
        detection: {
          ffmpeg: [
            { path: FFMPEG, version: '9.0.1' },
            { path: OTHER_FFMPEG, version: '7.1' },
          ],
          ffprobe: [],
        },
      });
      const status = await resolver.resolve();
      expect(status.ffmpeg).toEqual({
        source: 'detected',
        path: FFMPEG,
        version: '9.0.1',
      });
      expect(status.ffprobe.source).toBe('configured');
      expect(detect).toHaveBeenCalledTimes(1);
    });

    it('reports none when nothing is configured and nothing is found', async () => {
      const { resolver, changes } = setup({ detection: NONE });
      const status = await resolver.resolve();
      expect(status).toEqual({
        ffmpeg: { source: 'none' },
        ffprobe: { source: 'none' },
      });
      // The placeholder already said `none`, so nothing changed.
      expect(changes).toEqual([]);
    });

    it('emits changed only when the snapshot differs', async () => {
      const { resolver, changes } = setup();
      await resolver.resolve();
      await resolver.resolve();
      expect(changes).toHaveLength(1);
    });

    it('survives a detection failure, resolving to none', async () => {
      const { resolver } = setup();
      const failing = createBinaryResolver({
        readPaths: () => ({ ffmpeg: '', ffprobe: '' }),
        writePaths: () => undefined,
        probe: async () => ok('ffmpeg'),
        detect: async () => {
          throw new Error('shell exploded');
        },
      });
      const spy = vi
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      await expect(failing.resolve()).resolves.toEqual({
        ffmpeg: { source: 'none' },
        ffprobe: { source: 'none' },
      });
      spy.mockRestore();
      void resolver;
    });
  });

  describe('current', () => {
    it('awaits the first resolution, then answers from the snapshot', async () => {
      const { resolver, probe } = setup({
        paths: { ffmpeg: FFMPEG, ffprobe: FFPROBE },
      });
      const first = await resolver.current();
      expect(first.ffmpeg.version).toBe('9.0.1');
      const calls = probe.mock.calls.length;
      await expect(resolver.current()).resolves.toBe(first);
      expect(probe).toHaveBeenCalledTimes(calls);
    });

    it('returns the in-flight resolution rather than a stale snapshot', async () => {
      const { resolver } = setup({
        paths: { ffmpeg: FFMPEG, ffprobe: FFPROBE },
      });
      const pending = resolver.resolve();
      await expect(resolver.current()).resolves.toBe(await pending);
    });
  });

  describe('setPaths', () => {
    it('probes first and stores nothing when a path fails', async () => {
      const { resolver, writePaths, store } = setup();
      const before = await resolver.resolve();
      const result = await resolver.setPaths({
        ffmpeg: '/gone/ffmpeg',
        ffprobe: FFMPEG,
      });
      expect(result).toEqual({
        ok: false,
        errors: {
          ffmpeg: { kind: 'missing', message: '/gone/ffmpeg: ENOENT' },
          ffprobe: {
            kind: 'wrong-binary',
            message: `${FFMPEG} is ffmpeg, not ffprobe`,
          },
        },
      });
      expect(writePaths).not.toHaveBeenCalled();
      expect(store).toEqual({ ffmpeg: '', ffprobe: '' });
      await expect(resolver.current()).resolves.toEqual(before);
    });

    it('writes both paths and re-resolves when every path passes', async () => {
      const { resolver, writePaths, changes } = setup();
      await resolver.resolve();
      const result = await resolver.setPaths({
        ffmpeg: OTHER_FFMPEG,
        ffprobe: FFPROBE,
      });
      expect(writePaths).toHaveBeenCalledExactlyOnceWith({
        ffmpeg: OTHER_FFMPEG,
        ffprobe: FFPROBE,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.status.ffmpeg).toEqual({
        source: 'configured',
        path: OTHER_FFMPEG,
        version: '7.1',
      });
      expect(result.status.ffprobe.source).toBe('configured');
      expect(changes.at(-1)).toEqual(result.status);
    });

    it('returns a binary to auto-detection with an empty path, probing only the other', async () => {
      const { resolver, probe, detect } = setup({
        paths: { ffmpeg: FFMPEG, ffprobe: FFPROBE },
      });
      await resolver.resolve();
      probe.mockClear();
      const result = await resolver.setPaths({ ffmpeg: '', ffprobe: FFPROBE });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.status.ffmpeg.source).toBe('detected');
      expect(result.status.ffprobe.source).toBe('configured');
      expect(probe).not.toHaveBeenCalledWith('', expect.anything());
      expect(detect).toHaveBeenCalledTimes(1);
    });

    it('throws on a relative path (contract violation), before probing', async () => {
      const { resolver, probe } = setup();
      await expect(
        resolver.setPaths({ ffmpeg: 'bin/ffmpeg', ffprobe: '' })
      ).rejects.toThrow(/not absolute/);
      expect(probe).not.toHaveBeenCalled();
    });
  });

  describe('detect', () => {
    it('runs detection once and resolves with what it found', async () => {
      const { resolver, detect } = setup();
      const found = await resolver.detect();
      expect(found).toBe(HOMEBREW);
      expect(detect).toHaveBeenCalledTimes(1);
      const status = await resolver.current();
      expect(status.ffmpeg).toEqual({
        source: 'detected',
        path: FFMPEG,
        version: '9.0.1',
      });
    });
  });

  it('runs a resolve requested mid-flight after the current one, seeing writes made in between', async () => {
    // Detection holds the first pass open until released.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const store: BinaryPaths = { ffmpeg: '', ffprobe: '' };
    const resolver = createBinaryResolver({
      readPaths: () => ({ ...store }),
      writePaths: () => undefined,
      probe: async (path) =>
        HOMEBREW_PROBES[path] ?? {
          ok: false,
          error: { kind: 'missing', message: `${path}: ENOENT` },
        },
      detect: async () => {
        await gate;
        return NONE;
      },
    });
    const first = resolver.resolve();
    // Let the first pass start (and read the still-empty paths).
    await Promise.resolve();
    store.ffmpeg = FFMPEG;
    store.ffprobe = FFPROBE;
    const second = resolver.resolve();
    release();
    expect((await first).ffmpeg.source).toBe('none');
    expect((await second).ffmpeg).toEqual({
      source: 'configured',
      path: FFMPEG,
      version: '9.0.1',
    });
  });
});
