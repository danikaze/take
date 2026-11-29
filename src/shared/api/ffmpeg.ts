/** FFmpeg installation, source selection, and runtime resolution. */
import { isOneOf } from '@shared/utils/one-of';

import type {
  FfmpegBuildCatalog,
  FfmpegInstallProgress,
  FfmpegInstallResult,
  FfmpegUpdateCheck,
} from './ffmpeg-install';

/** The binaries the app resolves as ONE set (see {@link BinaryName}). */
export const BINARY_NAMES = ['ffmpeg', 'ffprobe'] as const;

/**
 * One of the two binaries the app depends on. Resolved together from day
 * one: structured stream probing needs `ffprobe`, every operation `ffmpeg`.
 */
export type BinaryName = (typeof BINARY_NAMES)[number];

/**
 * Whether an untrusted value names a binary.
 *
 * @param value - The candidate name.
 * @returns `true` when `value` is a {@link BinaryName}.
 */
export const isBinaryName = isOneOf(BINARY_NAMES);

/**
 * The configured path of each binary. A non-empty path is absolute.
 * An empty system path uses auto-detection.
 */
export type BinaryPaths = Record<BinaryName, string>;

/**
 * Whether an untrusted value is a {@link BinaryPaths} object: exactly one
 * string per binary. Absoluteness is checked in main (`node:path` knows the
 * platform's rule; `src/shared` doesn't).
 *
 * @param value - The candidate (an IPC argument).
 * @returns `true` when `value` has the shape.
 */
export function isBinaryPaths(value: unknown): value is BinaryPaths {
  if (typeof value !== 'object' || value === null) return false;
  return BINARY_NAMES.every(
    (name) => typeof (value as Record<string, unknown>)[name] === 'string'
  );
}

/**
 * Where a resolved binary came from: `configured` = the stored path (set by
 * the user, or by the managed download — roadmap 4.2), `detected` = no path
 * is stored and system detection found one, `none` = nothing is stored and
 * nothing was found.
 */
export type BinarySource = 'configured' | 'detected' | 'none';

/**
 * Why a binary's probe failed (see {@link BinaryError}): nothing at the path
 * (`missing`), a file the OS refuses to execute (`not-executable`), a
 * program that ran but didn't identify itself as ffmpeg/ffprobe
 * (`not-ffmpeg`), the OTHER binary of the pair (`wrong-binary`: an
 * `ffprobe` given as the `ffmpeg` path), or a probe that never answered
 * (`timeout` — a hung binary must not hang the app).
 */
export type BinaryErrorKind =
  'missing' | 'not-executable' | 'not-ffmpeg' | 'wrong-binary' | 'timeout';

/**
 * An EXPECTED probe failure, as data (roadmap 5.6: a thrown error crosses
 * IPC as its `message` only, losing `kind`).
 */
export type BinaryError = {
  /** The classified cause — the UI picks its copy from it. */
  kind: BinaryErrorKind;
  /** The underlying detail (`spawn ENOENT`, an exit code and stderr tail), for logs. */
  message: string;
};

/** The resolution of one binary (see {@link FfmpegStatus}). */
export type BinaryStatus = {
  /** Where the binary came from (see {@link BinarySource}). */
  source: BinarySource;
  /** The configured executable lives in Take's download directory. */
  managed?: true;
  /**
   * The path main spawns — the configured one, or the detected one. Absent
   * for `none`. Kept as configured/found (`/opt/homebrew/bin/ffmpeg`, a
   * symlink), never resolved to its target, which changes on every upgrade.
   */
  path?: string;
  /** The version the probe reported (`9.0.1`). Absent when the probe failed or nothing resolved. */
  version?: string;
  /** Why the probe of a `configured` path failed. Absent when `version` is present, and for `none`. */
  error?: BinaryError;
};

/**
 * Status of one pair of binaries. The app runs media commands when the
 * active pair passes {@link isFfmpegReady}.
 */
export type FfmpegStatus = Record<BinaryName, BinaryStatus>;

/**
 * Whether every binary resolved to a probed version — the gate between the
 * working app and roadmap 4.6's degraded flow.
 *
 * @param status - The current snapshot.
 * @returns `true` when both binaries have a version.
 */
export function isFfmpegReady(status: FfmpegStatus): boolean {
  return BINARY_NAMES.every((name) => status[name].version !== undefined);
}

/**
 * The binaries that are NOT usable in a snapshot — the ones the degraded
 * flow's copy names.
 *
 * @param status - The current snapshot.
 * @returns The names without a version, in {@link BINARY_NAMES} order.
 */
export function unavailableBinaries(status: FfmpegStatus): BinaryName[] {
  return BINARY_NAMES.filter((name) => status[name].version === undefined);
}

/** A system install detection found and probed (see {@link SystemDetection}). */
export type DetectedBinary = {
  /** The binary's path, as found (a Homebrew symlink stays a symlink). */
  path: string;
  /** The version its probe reported. */
  version: string;
};

export const FFMPEG_SOURCES = ['managed', 'system'] as const;
export type FfmpegSource = (typeof FFMPEG_SOURCES)[number];
export const isFfmpegSource = isOneOf(FFMPEG_SOURCES);

export type FfmpegConfiguration = {
  source: FfmpegSource;
  managedPaths: BinaryPaths;
  systemPaths: BinaryPaths;
  lastSystemPair: string;
};

export function isFfmpegConfiguration(
  value: unknown
): value is FfmpegConfiguration {
  if (typeof value !== 'object' || value === null) return false;
  const config = value as Partial<FfmpegConfiguration>;
  return (
    isFfmpegSource(config.source) &&
    isBinaryPaths(config.managedPaths) &&
    isBinaryPaths(config.systemPaths) &&
    typeof config.lastSystemPair === 'string'
  );
}

export type FfmpegResolution = {
  source: FfmpegSource;
  active: FfmpegStatus;
  managed: FfmpegStatus;
  system: FfmpegStatus;
  detected: FfmpegStatus;
  systemChangedOnStartup: boolean;
};

/**
 * What `ffmpeg.detectSystem` found: per binary, every candidate that
 * answered the probe, best location first.
 */
export type SystemDetection = Record<BinaryName, readonly DetectedBinary[]>;

/**
 * Result of `ffmpeg.setPaths` (see {@link FfmpegApiNamespace}): the new
 * snapshot, or the probe failure of each rejected path — in which case
 * NOTHING was written.
 */
export type SetPathsResult =
  | {
      /** Discriminant. */
      ok: true;
      /** The snapshot after re-resolving with the new paths. */
      status: FfmpegStatus;
    }
  | {
      /** Discriminant. */
      ok: false;
      /** Why each rejected path failed; a binary that passed has no entry. */
      errors: Partial<Record<BinaryName, BinaryError>>;
    };

/** Methods of the `ffmpeg` namespace: binary resolution, detection, configuration. */
export type FfmpegApiNamespace = {
  /**
   * The current resolution snapshot. Awaits the launch resolution (or any
   * re-resolution in flight), so the answer is never a placeholder.
   */
  getStatus(): Promise<FfmpegStatus>;
  getResolution(): Promise<FfmpegResolution>;
  selectSource(source: FfmpegSource, useDetection?: boolean): Promise<boolean>;
  /**
   * Looks for system installs again (known locations, then a login-shell
   * lookup — roadmap 4.1 a) and RE-RESOLVES: configured paths are
   * re-probed, unconfigured binaries pick up what was found. The new
   * snapshot arrives as `ffmpeg.statusChanged`; the candidates are returned.
   */
  detectSystem(): Promise<SystemDetection>;
  /** Probe and select an external pair. Empty paths revert to system detection. */
  setPaths(paths: BinaryPaths): Promise<SetPathsResult>;
  listBuilds(): Promise<FfmpegBuildCatalog>;
  getUpdateCheck(): Promise<FfmpegUpdateCheck | null>;
  installBuild(
    id: string,
    useInstalled?: boolean
  ): Promise<FfmpegInstallResult>;
  cancelInstall(): Promise<void>;
  chooseExisting(): Promise<SetPathsResult | undefined>;
};

/**
 * The `ffmpeg` slice of the bridged-method allowlist, aggregated into
 * `API_METHOD_NAMES` in `./index`. The `satisfies` clause catches a
 * misspelled or non-existent method name.
 */
export const FFMPEG_METHOD_NAMES = [
  'getStatus',
  'getResolution',
  'selectSource',
  'detectSystem',
  'setPaths',
  'listBuilds',
  'getUpdateCheck',
  'installBuild',
  'cancelInstall',
  'chooseExisting',
] as const satisfies readonly (keyof FfmpegApiNamespace & string)[];

/**
 * The `ffmpeg` namespace's push events (main → renderer; see "Adding an API
 * event" in AGENTS.md). The payload is the FULL snapshot, never a delta.
 */
export type FfmpegApiEvents = {
  /** The resolution changed — at launch, after `detectSystem`/`setPaths`. */
  'ffmpeg.statusChanged': FfmpegResolution;
  'ffmpeg.installProgress': FfmpegInstallProgress;
  'ffmpeg.updateCheckChanged': FfmpegUpdateCheck;
};

/**
 * The `ffmpeg` slice of the bridged-event allowlist, aggregated into
 * `API_EVENT_NAMES` in `./index`.
 */
export const FFMPEG_EVENT_NAMES = [
  'ffmpeg.statusChanged',
  'ffmpeg.installProgress',
  'ffmpeg.updateCheckChanged',
] as const satisfies readonly (keyof FfmpegApiEvents)[];
