import { dirname, isAbsolute, relative, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { probeBinaryVersion } from '@main/ffmpeg';
import type { BinaryVersionResult } from '@main/ffmpeg';
import { log } from '@main/logs';
import { BINARY_NAMES, isFfmpegReady } from '@shared/api';
import type {
  BinaryName,
  BinaryPaths,
  BinaryStatus,
  FfmpegConfiguration,
  FfmpegResolution,
  FfmpegSource,
  SetPathsResult,
  SystemDetection,
} from '@shared/api';
import { createEmitter } from '@shared/utils/emitter';
import type { Unsubscribe } from '@shared/utils/emitter';

import { detectSystem } from './detect-system';

export type BinaryResolverEvents = { changed: FfmpegResolution };

export type BinaryResolverOptions = {
  readConfiguration: () => FfmpegConfiguration | null;
  writeConfiguration: (config: FfmpegConfiguration) => void;
  readLegacyPaths: () => BinaryPaths;
  managedDirectory: string;
  probe?: (path: string) => Promise<BinaryVersionResult>;
  detect?: () => Promise<SystemDetection>;
};

export type BinaryResolver = {
  current(): Promise<FfmpegResolution['active']>;
  resolution(): Promise<FfmpegResolution>;
  resolve(): Promise<FfmpegResolution>;
  detect(): Promise<SystemDetection>;
  setPaths(paths: BinaryPaths): Promise<SetPathsResult>;
  registerManaged(
    paths: BinaryPaths,
    useInstalled: boolean
  ): Promise<SetPathsResult>;
  selectSource(source: FfmpegSource, useDetection?: boolean): Promise<boolean>;
  on<K extends keyof BinaryResolverEvents>(
    name: K,
    listener: (payload: BinaryResolverEvents[K]) => void
  ): Unsubscribe;
};

const EMPTY_PATHS: BinaryPaths = { ffmpeg: '', ffprobe: '' };
const NO_BINARY: BinaryStatus = { source: 'none' };

export function createBinaryResolver(
  options: BinaryResolverOptions
): BinaryResolver {
  const probe = options.probe ?? probeBinaryVersion;
  const detect = options.detect ?? (() => detectSystem());
  const emitter = createEmitter<BinaryResolverEvents>();
  let snapshot: FfmpegResolution | undefined;
  let pending: Promise<unknown> | undefined;
  let detection: SystemDetection | undefined;

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const run = (pending ?? Promise.resolve()).then(operation, operation);
    pending = run;
    const clear = (): void => {
      if (pending === run) pending = undefined;
    };
    void run.then(clear, clear);
    return run;
  }

  function isManaged(path: string): boolean {
    if (!isAbsolute(path)) return false;
    const child = relative(options.managedDirectory, path);
    return (
      child !== '' &&
      child !== '..' &&
      !child.startsWith(`..${sep}`) &&
      !isAbsolute(child)
    );
  }

  function readConfiguration(): FfmpegConfiguration {
    const stored = options.readConfiguration();
    if (stored) return stored;
    const legacy = options.readLegacyPaths();
    const wasManaged = BINARY_NAMES.every((name) => isManaged(legacy[name]));
    return {
      source: wasManaged ? 'managed' : 'system',
      managedPaths: wasManaged ? legacy : EMPTY_PATHS,
      systemPaths: wasManaged ? EMPTY_PATHS : legacy,
      lastSystemPair: '',
    };
  }

  async function probePath(
    name: BinaryName,
    path: string,
    managed = false
  ): Promise<BinaryStatus> {
    if (!path) return NO_BINARY;
    const result = await probe(path);
    const status: BinaryStatus = {
      source: 'configured',
      path,
      ...(managed ? { managed: true } : {}),
    };
    if (!result.ok) return { ...status, error: result.error };
    if (result.value.name !== name) {
      return {
        ...status,
        error: {
          kind: 'wrong-binary',
          message: `${path} is ${result.value.name}, not ${name}`,
        },
      };
    }
    return { ...status, version: result.value.version };
  }

  async function probePair(
    paths: BinaryPaths,
    managed = false
  ): Promise<FfmpegResolution['active']> {
    const [ffmpeg, ffprobe] = await Promise.all([
      probePath('ffmpeg', paths.ffmpeg, managed),
      probePath('ffprobe', paths.ffprobe, managed),
    ]);
    return { ffmpeg, ffprobe };
  }

  async function refreshDetection(): Promise<SystemDetection> {
    try {
      const found = await detect();
      return {
        ffmpeg: found.ffmpeg.filter(({ path }) => !isManaged(path)),
        ffprobe: found.ffprobe.filter(({ path }) => !isManaged(path)),
      };
    } catch (error) {
      log.error('System detection of ffmpeg failed:', error);
      return { ffmpeg: [], ffprobe: [] };
    }
  }

  function detectedPair(found: SystemDetection): FfmpegResolution['detected'] {
    const ffmpeg =
      found.ffmpeg.find(({ path }) =>
        found.ffprobe.some(
          (candidate) => dirname(candidate.path) === dirname(path)
        )
      ) ?? found.ffmpeg[0];
    const ffprobe =
      found.ffprobe.find(
        ({ path }) => ffmpeg && dirname(path) === dirname(ffmpeg.path)
      ) ?? found.ffprobe[0];
    return {
      ffmpeg: ffmpeg ? { ...ffmpeg, source: 'detected' } : NO_BINARY,
      ffprobe: ffprobe ? { ...ffprobe, source: 'detected' } : NO_BINARY,
    };
  }

  function publish(next: FfmpegResolution): FfmpegResolution {
    if (!isDeepStrictEqual(snapshot, next)) {
      snapshot = next;
      emitter.emit('changed', next);
    }
    return snapshot ?? next;
  }

  function apply(
    config: FfmpegConfiguration,
    managed: FfmpegResolution['managed'],
    system: FfmpegResolution['system'],
    detected: FfmpegResolution['detected']
  ): FfmpegResolution {
    const lastSystemPair =
      config.source === 'system' && isFfmpegReady(system)
        ? JSON.stringify(
            BINARY_NAMES.map((name) => [
              system[name].path,
              system[name].version,
            ])
          )
        : config.lastSystemPair;
    const systemChangedOnStartup =
      snapshot?.systemChangedOnStartup ??
      (config.source === 'system' &&
        config.lastSystemPair !== '' &&
        lastSystemPair !== config.lastSystemPair);

    const nextConfig = { ...config, lastSystemPair };
    if (!isDeepStrictEqual(options.readConfiguration(), nextConfig)) {
      options.writeConfiguration(nextConfig);
    }
    if (!snapshot && systemChangedOnStartup) {
      log.info(
        `System FFmpeg installation changed at startup. Using ffmpeg ${system.ffmpeg.version} and ffprobe ${system.ffprobe.version}.`
      );
    }
    return publish({
      source: config.source,
      active: config.source === 'managed' ? managed : system,
      managed,
      system,
      detected,
      systemChangedOnStartup,
    });
  }

  async function resolve(refresh = false): Promise<FfmpegResolution> {
    const config = readConfiguration();
    const [found, managed, external] = await Promise.all([
      refresh || !detection ? refreshDetection() : detection,
      probePair(config.managedPaths, true),
      probePair(config.systemPaths),
    ]);
    detection = found;
    const detected = detectedPair(found);
    const system = {
      ffmpeg: config.systemPaths.ffmpeg ? external.ffmpeg : detected.ffmpeg,
      ffprobe: config.systemPaths.ffprobe ? external.ffprobe : detected.ffprobe,
    };
    if (
      !snapshot &&
      config.source === 'system' &&
      config.lastSystemPair &&
      !isFfmpegReady(system) &&
      isFfmpegReady(detected)
    ) {
      return apply(
        { ...config, systemPaths: EMPTY_PATHS },
        managed,
        detected,
        detected
      );
    }
    return apply(config, managed, system, detected);
  }

  async function updatePaths(
    paths: BinaryPaths,
    managed: boolean,
    select: boolean
  ): Promise<SetPathsResult> {
    for (const name of BINARY_NAMES) {
      const path = paths[name];
      if ((!path && managed) || (path && !isAbsolute(path))) {
        throw new Error(`Invalid ${name} path: "${path}" is not absolute`);
      }
      if (path && isManaged(path) !== managed) {
        throw new Error(`Invalid location for ${name}: ${path}`);
      }
    }
    const pair = await probePair(paths, managed);
    const errors: Extract<SetPathsResult, { ok: false }>['errors'] = {};
    for (const name of BINARY_NAMES) {
      const error = pair[name].error;
      if (error) errors[name] = error;
    }
    if (Object.keys(errors).length > 0) return { ok: false, errors };

    const current = snapshot ?? (await resolve());
    const config = readConfiguration();
    const next = managed
      ? {
          ...config,
          managedPaths: paths,
          source: select ? ('managed' as const) : config.source,
        }
      : { ...config, systemPaths: paths, source: 'system' as const };
    const resolved = managed
      ? apply(next, pair, current.system, current.detected)
      : apply(
          next,
          current.managed,
          {
            ffmpeg: paths.ffmpeg ? pair.ffmpeg : current.detected.ffmpeg,
            ffprobe: paths.ffprobe ? pair.ffprobe : current.detected.ffprobe,
          },
          current.detected
        );
    return { ok: true, status: resolved.active };
  }

  async function resolution(): Promise<FfmpegResolution> {
    while (pending) {
      try {
        await pending;
      } catch (error) {
        if (!snapshot) throw error;
      }
    }
    return snapshot ?? enqueue(() => resolve());
  }

  return {
    current: async () => (await resolution()).active,
    resolution,
    resolve: () => enqueue(() => resolve(true)),
    detect: () =>
      enqueue(async () => {
        await resolve(true);
        return detection ?? { ffmpeg: [], ffprobe: [] };
      }),
    setPaths: (paths) => enqueue(() => updatePaths(paths, false, true)),
    registerManaged: (paths, useInstalled) =>
      enqueue(() => updatePaths(paths, true, useInstalled)),
    selectSource: (source, useDetection = false) =>
      enqueue(async () => {
        const current = await resolve(source === 'system');
        const config = readConfiguration();
        const system = useDetection ? current.detected : current.system;
        if (!isFfmpegReady(source === 'system' ? system : current.managed))
          return false;
        apply(
          {
            ...config,
            source,
            systemPaths: useDetection ? EMPTY_PATHS : config.systemPaths,
          },
          current.managed,
          system,
          current.detected
        );
        return true;
      }),
    on: (name, listener) => emitter.on(name, listener),
  };
}
