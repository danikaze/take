/**
 * Contract of the `ffmpeg` API namespace: the renderer's window onto main's
 * binary RESOLUTION (roadmap step 4) — which `ffmpeg`/`ffprobe` the app will
 * spawn, where they came from, and whether they answered a version probe.
 * Nothing here runs media operations; those are the `media` queries and the
 * `jobs` (roadmap 5). Implementations live in `src/main/api/ffmpeg.ts` over
 * the resolver in `src/main/binaries`.
 *
 * The stored setting is a PATH per binary, never a version (roadmap 4.3):
 * main probes `<path> -version` at launch and on demand, and that probe IS
 * the validation. An empty path means "auto": the first system install
 * detection finds is used.
 */
import { isOneOf } from '@shared/utils/one-of';

import type {
  FfmpegBuildCatalog,
  FfmpegInstallProgress,
  FfmpegInstallResult,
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
 * The configured path of each binary — the `ffmpegPath`/`ffprobePath`
 * settings as one object. `''` = unset (auto-detect); anything else must be
 * an absolute path.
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
 * The full resolution snapshot, one entry per binary — the renderer's ONLY
 * view of the binaries (Settings → Advanced shows it; the About screen
 * deliberately lists no ffmpeg row). The app is usable only while
 * {@link isFfmpegReady} — otherwise the shell shows the degraded flow
 * (roadmap 4.6).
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

/**
 * What `ffmpeg.detectSystem` found: per binary, every candidate that
 * answered the probe, best location first — the first is what resolution
 * uses while no path is configured.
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
  /**
   * Looks for system installs again (known locations, then a login-shell
   * lookup — roadmap 4.1 a) and RE-RESOLVES: configured paths are
   * re-probed, unconfigured binaries pick up what was found. The new
   * snapshot arrives as `ffmpeg.statusChanged`; the candidates are returned.
   */
  detectSystem(): Promise<SystemDetection>;
  /**
   * Configures the binary paths — `''` returns a binary to auto-detection.
   * Every non-empty path is probed FIRST: a path that is missing, not
   * executable, not ffmpeg/ffprobe, or the other binary of the pair is
   * reported in the result and nothing is stored. When every path passes,
   * both settings are written and the snapshot re-resolved. A non-absolute
   * path, or anything that isn't a {@link BinaryPaths}, is a contract
   * violation and throws. This is the ONLY way the path settings change:
   * `settings.set` rejects them (see `MAIN_OWNED_SETTING_KEYS`).
   */
  setPaths(paths: BinaryPaths): Promise<SetPathsResult>;
  listBuilds(): Promise<FfmpegBuildCatalog>;
  installBuild(id: string): Promise<FfmpegInstallResult>;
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
  'detectSystem',
  'setPaths',
  'listBuilds',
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
  'ffmpeg.statusChanged': FfmpegStatus;
  'ffmpeg.installProgress': FfmpegInstallProgress;
};

/**
 * The `ffmpeg` slice of the bridged-event allowlist, aggregated into
 * `API_EVENT_NAMES` in `./index`.
 */
export const FFMPEG_EVENT_NAMES = [
  'ffmpeg.statusChanged',
  'ffmpeg.installProgress',
] as const satisfies readonly (keyof FfmpegApiEvents)[];
