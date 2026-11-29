import { isAbsolute, relative, sep } from 'node:path';

import { probeBinaryVersion } from '@main/ffmpeg';
import type { BinaryVersionResult } from '@main/ffmpeg';
import { log } from '@main/logs';
import { BINARY_NAMES } from '@shared/api';
import type {
  BinaryError,
  BinaryName,
  BinaryPaths,
  BinaryStatus,
  FfmpegStatus,
  SetPathsResult,
  SystemDetection,
} from '@shared/api';
import { createEmitter } from '@shared/utils/emitter';
import type { Unsubscribe } from '@shared/utils/emitter';

import { detectSystem } from './detect-system';

/** The resolver's events (see {@link BinaryResolver.on}). */
export type BinaryResolverEvents = {
  /** The snapshot changed — the payload is the FULL new {@link FfmpegStatus}. */
  changed: FfmpegStatus;
};

/** Options of {@link createBinaryResolver}. */
export type BinaryResolverOptions = {
  /** Reads the configured paths (the `ffmpegPath`/`ffprobePath` settings). */
  readPaths: () => BinaryPaths;
  /** Persists the configured paths — called ONLY after every path probed fine. */
  writePaths: (paths: BinaryPaths) => void;
  /** Take's per-platform download directory, when supplied by main. */
  managedDirectory?: string;
  /** The probe. Defaults to layer A's; injectable for tests. */
  probe?: (
    path: string,
    options: { signal?: AbortSignal }
  ) => Promise<BinaryVersionResult>;
  /** System detection. Defaults to the real one; injectable for tests. */
  detect?: () => Promise<SystemDetection>;
};

/**
 * Main's knowledge of WHICH `ffmpeg`/`ffprobe` to spawn (roadmap step 4):
 * the configured path when one is stored, else the first system install
 * detection finds, each probed for its version — and re-probed on every
 * resolution, because paths rot (a deleted file, a brew upgrade). A
 * configured path that fails stays configured and reports its error; it
 * never silently falls back to detection, so the user sees what broke.
 */
export type BinaryResolver = {
  /**
   * The current snapshot — awaiting the launch resolution, or any
   * resolution in flight, so the answer is never the placeholder.
   *
   * @returns The resolved {@link FfmpegStatus}.
   */
  current(): Promise<FfmpegStatus>;
  /**
   * Resolves again from the stored paths: re-probes configured binaries,
   * re-detects for unconfigured ones. Emits `changed` when the snapshot
   * differs. Called while a resolution is in flight, it runs AFTER it —
   * so a call made right after a settings write always sees the write.
   *
   * @returns The new snapshot.
   */
  resolve(): Promise<FfmpegStatus>;
  /**
   * Runs system detection, then resolves with what it found (one detection
   * pass, not two).
   *
   * @returns The candidates detection found.
   */
  detect(): Promise<SystemDetection>;
  /**
   * Configures the paths — see `ffmpeg.setPaths` in the contract: probes
   * first, writes only when every non-empty path passed, then resolves.
   * A non-empty path that isn't absolute throws (contract violation).
   *
   * @param paths - The new paths (`''` = auto-detect).
   * @returns The new snapshot, or the failure of each rejected path.
   */
  setPaths(paths: BinaryPaths): Promise<SetPathsResult>;
  /**
   * Listens for {@link BinaryResolverEvents}.
   *
   * @typeParam K - The event name.
   * @param name - The event.
   * @param listener - Called with each payload.
   * @returns A function that stops listening.
   */
  on<K extends keyof BinaryResolverEvents>(
    name: K,
    listener: (payload: BinaryResolverEvents[K]) => void
  ): Unsubscribe;
};

/** The snapshot before anything resolved: nothing known about either binary. */
const UNRESOLVED: FfmpegStatus = {
  ffmpeg: { source: 'none' },
  ffprobe: { source: 'none' },
};

/** Whether two snapshots say the same thing (so `changed` fires only on real change). */
function sameStatus(a: FfmpegStatus, b: FfmpegStatus): boolean {
  return BINARY_NAMES.every((name) => {
    const x = a[name];
    const y = b[name];
    return (
      x.source === y.source &&
      x.managed === y.managed &&
      x.path === y.path &&
      x.version === y.version &&
      x.error?.kind === y.error?.kind &&
      x.error?.message === y.error?.message
    );
  });
}

/**
 * Probes `path` expecting it to be `name`: the probe's own failure, or
 * `wrong-binary` when the banner names the other one.
 */
async function probeAs(
  probe: NonNullable<BinaryResolverOptions['probe']>,
  name: BinaryName,
  path: string
): Promise<{ version: string } | { error: BinaryError }> {
  const result = await probe(path, {});
  if (!result.ok) return { error: result.error };
  if (result.value.name !== name) {
    return {
      error: {
        kind: 'wrong-binary',
        message: `${path} is ${result.value.name}, not ${name}`,
      },
    };
  }
  return { version: result.value.version };
}

/**
 * Creates the {@link BinaryResolver}. One per process, wired by
 * `src/main/api/ffmpeg.ts` to the settings module and the `statusChanged`
 * push event.
 *
 * @param options - The settings accessors and the test seams.
 * @returns A resolver holding the `UNRESOLVED` placeholder until its first `resolve()`.
 * @example
 * ```ts
 * const resolver = createBinaryResolver({
 *   readPaths: () => ({ ffmpeg: readSetting('ffmpegPath'), ffprobe: readSetting('ffprobePath') }),
 *   writePaths: ({ ffmpeg, ffprobe }) => { writeSetting('ffmpegPath', ffmpeg); writeSetting('ffprobePath', ffprobe); },
 * });
 * resolver.on('changed', (status) => emitApiEvent('ffmpeg.statusChanged', status));
 * void resolver.resolve();
 * ```
 */
export function createBinaryResolver(
  options: BinaryResolverOptions
): BinaryResolver {
  const probe = options.probe ?? probeBinaryVersion;
  const detect = options.detect ?? (() => detectSystem());
  const emitter = createEmitter<BinaryResolverEvents>();

  let status = UNRESOLVED;
  let resolvedOnce = false;
  let inFlight: Promise<FfmpegStatus> | undefined;

  /** One binary's resolution from its configured path, or from detection. */
  async function resolveBinary(
    name: BinaryName,
    configured: string,
    detection: SystemDetection | undefined
  ): Promise<BinaryStatus> {
    if (configured !== '') {
      const probed = await probeAs(probe, name, configured);
      const insideManagedDirectory = options.managedDirectory
        ? relative(options.managedDirectory, configured)
        : '';
      const managed =
        insideManagedDirectory !== '' &&
        insideManagedDirectory !== '..' &&
        !insideManagedDirectory.startsWith(`..${sep}`) &&
        !isAbsolute(insideManagedDirectory);
      return {
        source: 'configured',
        path: configured,
        ...(managed ? { managed: true } : {}),
        ...probed,
      };
    }
    const found = detection?.[name][0];
    if (!found) return { source: 'none' };
    return { source: 'detected', path: found.path, version: found.version };
  }

  /** One full pass: read the paths, detect if anything is unconfigured, probe. */
  async function pass(detection?: SystemDetection): Promise<FfmpegStatus> {
    const paths = options.readPaths();
    const needsDetection = BINARY_NAMES.some((name) => paths[name] === '');
    const found =
      detection ??
      (needsDetection
        ? await detect().catch((error: unknown) => {
            log.error('System detection of ffmpeg failed:', error);
            return undefined;
          })
        : undefined);
    const [ffmpeg, ffprobe] = await Promise.all(
      BINARY_NAMES.map((name) => resolveBinary(name, paths[name], found))
    );
    const next: FfmpegStatus = {
      ffmpeg: ffmpeg ?? { source: 'none' },
      ffprobe: ffprobe ?? { source: 'none' },
    };
    resolvedOnce = true;
    if (!sameStatus(status, next)) {
      status = next;
      emitter.emit('changed', next);
    }
    return status;
  }

  /** Queues a pass after any in-flight one, so it sees every write made before the call. */
  function schedule(detection?: SystemDetection): Promise<FfmpegStatus> {
    const run = (inFlight ?? Promise.resolve()).then(
      () => pass(detection),
      () => pass(detection)
    );
    inFlight = run;
    const clear = (): void => {
      if (inFlight !== run) return;
      inFlight = undefined;
    };
    void run.then(clear, clear);
    return run;
  }

  return {
    current: () =>
      inFlight ?? (resolvedOnce ? Promise.resolve(status) : schedule()),

    resolve: () => schedule(),

    async detect() {
      const detection = await detect();
      await schedule(detection);
      return detection;
    },

    async setPaths(paths) {
      for (const name of BINARY_NAMES) {
        const candidate = paths[name];
        if (candidate !== '' && !isAbsolute(candidate)) {
          throw new Error(
            `Invalid ${name} path: ${JSON.stringify(candidate)} is not absolute`
          );
        }
      }
      const errors: Partial<Record<BinaryName, BinaryError>> = {};
      await Promise.all(
        BINARY_NAMES.map(async (name) => {
          if (paths[name] === '') return;
          const probed = await probeAs(probe, name, paths[name]);
          if (!('error' in probed)) return;
          errors[name] = probed.error;
        })
      );
      if (Object.keys(errors).length > 0) return { ok: false, errors };
      options.writePaths({ ffmpeg: paths.ffmpeg, ffprobe: paths.ffprobe });
      return { ok: true, status: await schedule() };
    },

    on: (name, listener) => emitter.on(name, listener),
  };
}
