import { describe, expect, it, vi } from 'vitest';

import { createBinaryResolver } from '@main/binaries';
import type { BinaryVersionResult } from '@main/ffmpeg';
import type {
  BinaryPaths,
  FfmpegConfiguration,
  FfmpegResolution,
  SystemDetection,
} from '@shared/api';

const FFMPEG = '/opt/homebrew/bin/ffmpeg';
const FFPROBE = '/opt/homebrew/bin/ffprobe';
const OTHER_FFMPEG = '/usr/local/bin/ffmpeg';
const MANAGED_DIRECTORY = '/take/bin';
const MANAGED = {
  ffmpeg: '/take/bin/release/ffmpeg',
  ffprobe: '/take/bin/release/ffprobe',
};
const EMPTY = { ffmpeg: '', ffprobe: '' };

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
  configuration,
}: {
  paths?: BinaryPaths;
  probes?: ProbeTable;
  detection?: SystemDetection;
  configuration?: FfmpegConfiguration;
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
  let config = configuration ?? null;
  const writeConfiguration = vi.fn((next: FfmpegConfiguration) => {
    config = next;
  });
  const changes: FfmpegResolution['active'][] = [];
  const resolver = createBinaryResolver({
    readConfiguration: () => config,
    writeConfiguration,
    readLegacyPaths: () => ({ ...store }),
    managedDirectory: MANAGED_DIRECTORY,
    probe,
    detect,
  });
  resolver.on('changed', ({ active }) => changes.push(active));
  return { resolver, probe, detect, writeConfiguration, changes };
}

describe('createBinaryResolver', () => {
  describe('resolve', () => {
    it('probes configured paths and reports them as configured while detecting system tools independently', async () => {
      const { resolver, detect, changes } = setup({
        paths: { ffmpeg: FFMPEG, ffprobe: FFPROBE },
      });
      const { active: status } = await resolver.resolve();
      expect(status).toEqual({
        ffmpeg: { source: 'configured', path: FFMPEG, version: '9.0.1' },
        ffprobe: { source: 'configured', path: FFPROBE, version: '9.0.1' },
      });
      expect(detect).toHaveBeenCalledTimes(1);
      expect(changes).toEqual([status]);
    });

    it('keeps a configured path that fails its probe, with the error — no fallback', async () => {
      const { resolver, detect } = setup({
        paths: { ffmpeg: '/gone/ffmpeg', ffprobe: FFPROBE },
      });
      const { active: status } = await resolver.resolve();
      expect(status.ffmpeg).toEqual({
        source: 'configured',
        path: '/gone/ffmpeg',
        error: { kind: 'missing', message: '/gone/ffmpeg: ENOENT' },
      });
      expect(status.ffprobe.version).toBe('9.0.1');
      expect(detect).toHaveBeenCalledTimes(1);
    });

    it('rejects a configured path that is the other binary as wrong-binary', async () => {
      const { resolver } = setup({
        paths: { ffmpeg: FFPROBE, ffprobe: FFPROBE },
      });
      const { active: status } = await resolver.resolve();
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
      const { active: status } = await resolver.resolve();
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
      const { active: status } = await resolver.resolve();
      expect(status).toEqual({
        ffmpeg: { source: 'none' },
        ffprobe: { source: 'none' },
      });
      expect(changes).toEqual([status]);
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
        readConfiguration: () => null,
        writeConfiguration: () => undefined,
        readLegacyPaths: () => EMPTY,
        managedDirectory: MANAGED_DIRECTORY,
        probe: async () => ok('ffmpeg'),
        detect: async () => {
          throw new Error('shell exploded');
        },
      });
      const spy = vi
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      await expect(failing.current()).resolves.toEqual({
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
      await expect(resolver.current()).resolves.toBe((await pending).active);
    });
  });

  describe('setPaths', () => {
    it('probes first and stores nothing when a path fails', async () => {
      const { resolver, writeConfiguration } = setup();
      const { active: before } = await resolver.resolve();
      writeConfiguration.mockClear();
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
      expect(writeConfiguration).not.toHaveBeenCalled();
      await expect(resolver.current()).resolves.toEqual(before);
    });

    it('writes both paths and re-resolves when every path passes', async () => {
      const { resolver, writeConfiguration, changes } = setup();
      await resolver.resolve();
      writeConfiguration.mockClear();
      const result = await resolver.setPaths({
        ffmpeg: OTHER_FFMPEG,
        ffprobe: FFPROBE,
      });
      expect(writeConfiguration).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          systemPaths: { ffmpeg: OTHER_FFMPEG, ffprobe: FFPROBE },
        })
      );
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
      expect(found).toEqual(HOMEBREW);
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
      readConfiguration: () => null,
      writeConfiguration: () => undefined,
      readLegacyPaths: () => ({ ...store }),
      managedDirectory: MANAGED_DIRECTORY,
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
    expect((await first).active.ffmpeg.source).toBe('none');
    expect((await second).active.ffmpeg).toEqual({
      source: 'configured',
      path: FFMPEG,
      version: '9.0.1',
    });
  });
  it('migrates managed paths and retains the chosen source when the other pair is newer', async () => {
    const { resolver } = setup({
      paths: MANAGED,
      probes: {
        ...HOMEBREW_PROBES,
        [MANAGED.ffmpeg]: ok('ffmpeg', '8.0'),
        [MANAGED.ffprobe]: ok('ffprobe', '8.0'),
      },
    });
    const initial = await resolver.resolve();
    expect(initial.source).toBe('managed');
    expect(initial.active.ffmpeg.version).toBe('8.0');
    expect(initial.detected.ffmpeg.version).toBe('9.0.1');
    expect(initial.systemChangedOnStartup).toBe(false);
    expect(await resolver.selectSource('system')).toBe(true);
    expect((await resolver.current()).ffmpeg.path).toBe(FFMPEG);
    expect(await resolver.selectSource('managed')).toBe(true);
    expect((await resolver.current()).ffmpeg.path).toBe(MANAGED.ffmpeg);
  });

  it('registers an installation without switching, and requires a complete pair to switch', async () => {
    const { resolver } = setup({
      probes: {
        ...HOMEBREW_PROBES,
        [MANAGED.ffmpeg]: ok('ffmpeg'),
        [MANAGED.ffprobe]: ok('ffprobe'),
      },
    });
    expect(await resolver.selectSource('managed')).toBe(false);
    expect((await resolver.registerManaged(MANAGED, false)).ok).toBe(true);
    const { active, managed, source } = await resolver.resolution();
    expect(source).toBe('system');
    expect(active.ffmpeg.path).toBe(FFMPEG);
    expect(managed.ffmpeg.path).toBe(MANAGED.ffmpeg);
    expect(await resolver.selectSource('managed')).toBe(true);
  });

  it('reports an in-place system upgrade once and keeps the detected version', async () => {
    const before = setup();
    await before.resolver.resolve();
    const detection = {
      ffmpeg: [{ path: FFMPEG, version: '10.0' }],
      ffprobe: [{ path: FFPROBE, version: '10.0' }],
    };
    const restarted = setup({
      configuration: before.writeConfiguration.mock.calls[0]?.[0],
      detection,
    });
    const updated = await restarted.resolver.resolve();
    expect(updated.systemChangedOnStartup).toBe(true);
    expect(updated.active.ffmpeg.version).toBe('10.0');
    const nextLaunch = setup({
      configuration: restarted.writeConfiguration.mock.calls[0]?.[0],
      detection,
    });
    expect((await nextLaunch.resolver.resolve()).systemChangedOnStartup).toBe(
      false
    );
  });

  it('leaves a missing selected managed pair unavailable even when system tools exist', async () => {
    const { resolver } = setup({ paths: MANAGED });
    const { active, system, source } = await resolver.resolve();
    expect(source).toBe('managed');
    expect(active.ffmpeg.error?.kind).toBe('missing');
    expect(system.ffmpeg.path).toBe(FFMPEG);
  });
  it('re-detects a working system pair at startup after previously selected paths disappear', async () => {
    const before = setup({ paths: { ffmpeg: OTHER_FFMPEG, ffprobe: FFPROBE } });
    await before.resolver.resolve();
    const restarted = setup({
      configuration: before.writeConfiguration.mock.calls[0]?.[0],
      probes: { [FFPROBE]: ok('ffprobe') },
    });

    const updated = await restarted.resolver.resolve();
    expect(updated.source).toBe('system');
    expect(updated.systemChangedOnStartup).toBe(true);
    expect(updated.active.ffmpeg.path).toBe(FFMPEG);
    expect(updated.active.ffmpeg.source).toBe('detected');
    expect(restarted.writeConfiguration).toHaveBeenCalledWith(
      expect.objectContaining({ systemPaths: EMPTY })
    );
  });
});
