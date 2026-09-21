import type { BinaryError, BinaryName } from '@shared/api';
import { isBinaryName } from '@shared/api';
import type { Milliseconds } from '@shared/types';

import { isFfmpegError } from './ffmpeg-error';
import type { FfmpegError } from './ffmpeg-error';
import { spawnBinary } from './spawn-binary';

/** What a successful probe learned (see {@link BinaryVersionResult}). */
export type BinaryVersion = {
  /** Which binary answered — read from the banner, NOT assumed from the path. */
  name: BinaryName;
  /** The version string after `version ` (`9.0.1`, `n7.1-3`, `N-115000-gabc`). */
  version: string;
};

/**
 * Result of {@link probeBinaryVersion}: expected failures are data
 * (roadmap 5.6); only a cancellation, or a bug, throws.
 */
export type BinaryVersionResult =
  | {
      /** Discriminant. */
      ok: true;
      /** The identified binary and its version. */
      value: BinaryVersion;
    }
  | {
      /** Discriminant. */
      ok: false;
      /** Why the path isn't a usable binary (never `wrong-binary` here — the probe doesn't know what was expected). */
      error: BinaryError;
    };

/** Options of {@link probeBinaryVersion}. */
export type ProbeBinaryVersionOptions = {
  /** Aborting throws (the caller's own doing — not an expected failure). */
  signal?: AbortSignal;
};

/**
 * Time budget of a probe. `-version` answers in milliseconds; a binary that
 * hangs (a stale network mount, a program that isn't ffmpeg waiting on
 * input) must not hang the launch.
 */
export const PROBE_TIMEOUT: Milliseconds = 5_000;

/** The first banner line: `ffmpeg version 9.0.1 Copyright (c) …`. */
const VERSION_BANNER = /^(ffmpeg|ffprobe) version (\S+)/m;

/**
 * Reads the binary's identity out of its `-version` output.
 *
 * @param output - The probe's stdout (and stderr — older builds printed the banner there).
 * @returns The binary and version, or `undefined` when no banner is found.
 */
export function parseVersionBanner(output: string): BinaryVersion | undefined {
  const match = VERSION_BANNER.exec(output);
  const name = match?.[1];
  const version = match?.[2];
  if (!isBinaryName(name) || version === undefined) return undefined;
  return { name, version };
}

/**
 * Probes a binary: runs `<path> -version` and reads the `ffmpeg version X` /
 * `ffprobe version X` banner. THE validation of a binary path (roadmap 4.3):
 * it proves the path exists, executes, and is actually ffmpeg or ffprobe —
 * and reports which, so a caller expecting one can refuse the other. Every
 * expected failure comes back as a {@link BinaryError}; an abort rethrows.
 *
 * @param path - Absolute path of the binary to probe.
 * @param options - Cancellation.
 * @returns The identified binary, or the classified failure.
 * @example
 * ```ts
 * const result = await probeBinaryVersion('/opt/homebrew/bin/ffprobe');
 * if (result.ok && result.value.name === 'ffprobe') {
 *   console.log(result.value.version); // '9.0.1'
 * }
 * ```
 */
export async function probeBinaryVersion(
  path: string,
  { signal }: ProbeBinaryVersionOptions = {}
): Promise<BinaryVersionResult> {
  const output: string[] = [];
  const collect = (line: string): void => {
    output.push(line);
  };
  try {
    await spawnBinary(path, ['-version'], {
      signal,
      timeout: PROBE_TIMEOUT,
      onStdout: collect,
      onStderr: collect,
    });
  } catch (error) {
    if (!isFfmpegError(error) || error.kind === 'cancelled') {
      throw error;
    }
    return { ok: false, error: classifyProbeFailure(error) };
  }
  const value = parseVersionBanner(output.join('\n'));
  if (!value) {
    return {
      ok: false,
      error: {
        kind: 'not-ffmpeg',
        message: `${path} ran but printed no ffmpeg/ffprobe version banner`,
      },
    };
  }
  return { ok: true, value };
}

/** Maps a runner failure onto the probe's expected-failure kinds. */
function classifyProbeFailure(error: FfmpegError): BinaryError {
  switch (error.kind) {
    case 'binary-missing':
      return { kind: 'missing', message: error.message };
    case 'spawn':
      return { kind: 'not-executable', message: error.message };
    case 'timeout':
      return { kind: 'timeout', message: error.message };
    case 'exit':
      return {
        kind: 'not-ffmpeg',
        message:
          error.stderrTail === ''
            ? error.message
            : `${error.message}: ${error.stderrTail}`,
      };
    case 'cancelled':
      // Rethrown by the caller before reaching here; typed for exhaustiveness.
      return { kind: 'not-ffmpeg', message: error.message };
    default:
      return error.kind satisfies never;
  }
}
