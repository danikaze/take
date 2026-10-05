import { access, constants } from 'node:fs/promises';
import path from 'node:path';

import { isFfmpegError, probeBinaryVersion, spawnBinary } from '@main/ffmpeg';
import type { BinaryVersionResult } from '@main/ffmpeg';
import { log } from '@main/logs';
import { BINARY_NAMES, isBinaryName } from '@shared/api';
import type { BinaryName, DetectedBinary, SystemDetection } from '@shared/api';
import type { Milliseconds } from '@shared/types';

/** Options of {@link detectSystem}. */
export type DetectSystemOptions = {
  /** The platform whose install locations to search. Defaults to the running one. */
  platform?: NodeJS.Platform;
  /** The environment the per-user locations derive from. Defaults to `process.env`. */
  env?: NodeJS.ProcessEnv;
  /**
   * The directories to look in, replacing {@link systemBinaryDirectories}'
   * table — for tests, which point at a temp dir holding a fake binary.
   */
  directories?: readonly string[];
  /**
   * Whether to ask a login shell where the binaries are when the
   * directories had none (`command -v`; macOS/Linux only). Defaults to
   * `true`; tests turn it off to stay machine-independent.
   */
  shellLookup?: boolean;
  /** The probe deciding whether a candidate IS the binary. Defaults to the real one. */
  probe?: (
    candidate: string,
    options: { signal?: AbortSignal }
  ) => Promise<BinaryVersionResult>;
  /** Aborts the probes and the shell lookup. */
  signal?: AbortSignal;
};

/**
 * Time budget of the login-shell lookup: a heavy `.zprofile` takes a
 * moment, a broken one could hang.
 */
export const SHELL_LOOKUP_TIMEOUT: Milliseconds = 5_000;

/**
 * Where a system-wide ffmpeg install puts its binaries, best location first
 * (see {@link detectSystem}). macOS: Homebrew on Apple silicon, Homebrew on
 * Intel (also the classic `make install` prefix), MacPorts. Linux: the
 * distribution's package, a local build, snap. Windows: the winget, scoop
 * and Chocolatey shim folders — `where.exe` covers the PATH itself there.
 *
 * @param platform - The platform to list for.
 * @param env - The environment the per-user Windows locations derive from.
 * @returns The absolute directories to look in, in priority order.
 */
export function systemBinaryDirectories(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv
): readonly string[] {
  switch (platform) {
    case 'darwin':
      return ['/opt/homebrew/bin', '/usr/local/bin', '/opt/local/bin'];
    case 'win32': {
      const { join } = path.win32;
      const programData = env['ProgramData'] ?? 'C:\\ProgramData';
      const scoop =
        env['SCOOP'] ??
        (env['USERPROFILE'] ? join(env['USERPROFILE'], 'scoop') : undefined);
      const localAppData = env['LOCALAPPDATA'];
      return [
        ...(localAppData
          ? [join(localAppData, 'Microsoft', 'WinGet', 'Links')]
          : []),
        ...(scoop ? [join(scoop, 'shims')] : []),
        join(
          env['ChocolateyInstall'] ?? join(programData, 'chocolatey'),
          'bin'
        ),
      ];
    }
    default:
      return ['/usr/bin', '/usr/local/bin', '/snap/bin'];
  }
}

/**
 * The absolute paths in a `command -v` / `where.exe` output, one per line
 * — anything else (an alias definition, a shell function name, a "not
 * found" message) is dropped.
 *
 * @param output - The lookup's stdout.
 * @returns The absolute paths found, in output order.
 */
export function parseShellLookup(output: string): string[] {
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(
      (line) =>
        line !== '' &&
        (path.posix.isAbsolute(line) || path.win32.isAbsolute(line))
    );
}

/** The executable's file name on a platform. */
function executableName(name: BinaryName, platform: NodeJS.Platform): string {
  return platform === 'win32' ? `${name}.exe` : name;
}

/** Whether a file exists and (on POSIX) is executable. */
async function isExecutable(candidate: string): Promise<boolean> {
  try {
    await access(candidate, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Runs a lookup command and returns the absolute paths it printed. A
 * non-zero exit (the shell's or `where.exe`'s "not found") still yields
 * whatever WAS printed; a missing shell, a spawn failure or a timeout
 * yields nothing.
 */
async function lookupPaths(
  command: string,
  args: readonly string[],
  signal: AbortSignal | undefined
): Promise<string[]> {
  const lines: string[] = [];
  try {
    await spawnBinary(command, args, {
      signal,
      timeout: SHELL_LOOKUP_TIMEOUT,
      onStdout: (line) => {
        lines.push(line);
      },
    });
  } catch (error) {
    if (!isFfmpegError(error) || error.kind === 'cancelled') {
      throw error;
    }
    if (error.kind === 'timeout') {
      // A slow login profile delays every detection by the whole timeout.
      log.warn(
        `Looking the binaries up with ${command} timed out:`,
        error.message
      );
      return [];
    }
    if (error.kind !== 'exit') {
      log.debug(
        `Looking the binaries up with ${command} failed:`,
        error.message
      );
      return [];
    }
  }
  return parseShellLookup(lines.join('\n'));
}

/**
 * Where a user's LOGIN shell finds the binaries. A GUI app inherits
 * launchd's minimal PATH on macOS (and a display manager's on Linux), so
 * the app's own PATH lookup would miss a `brew`/`apt` install the user's
 * terminal sees; `$SHELL -lc` sources the login profile (`.zprofile`,
 * `.bash_profile` — where Homebrew's `shellenv` goes) and asks it. Files
 * only read by INTERACTIVE shells (`.zshrc`) are deliberately not sourced:
 * they may prompt, print, or hang without a TTY.
 */
async function loginShellLookup(
  env: NodeJS.ProcessEnv,
  signal: AbortSignal | undefined
): Promise<string[]> {
  const shell = env['SHELL'] ?? '/bin/sh';
  const script = BINARY_NAMES.map((name) => `command -v ${name}`).join('; ');
  return lookupPaths(shell, ['-lc', script], signal);
}

/** Probes each candidate and keeps the ones that ARE `name`, in order. */
async function probeCandidates(
  name: BinaryName,
  candidates: readonly string[],
  probe: NonNullable<DetectSystemOptions['probe']>,
  signal: AbortSignal | undefined
): Promise<DetectedBinary[]> {
  const results = await Promise.all(
    candidates.map((candidate) => probe(candidate, { signal }))
  );
  const detected: DetectedBinary[] = [];
  results.forEach((result, index) => {
    const candidate = candidates[index];
    if (candidate === undefined) return;
    if (!result.ok) {
      log.debug(
        `Detection skipped ${candidate}: its probe failed (${result.error.kind})`
      );
      return;
    }
    if (result.value.name !== name) {
      log.debug(`Detection skipped ${candidate}: it is ${result.value.name}`);
      return;
    }
    detected.push({ path: candidate, version: result.value.version });
  });
  return detected;
}

/**
 * Finds the system-installed binaries (roadmap 4.1 a), best-effort: the
 * known install directories of the platform ({@link systemBinaryDirectories})
 * — plus `where.exe` on Windows, whose GUI apps DO see the user's PATH —
 * then, for a binary still not found, the login shell's own lookup
 * ({@link loginShellLookup}). Every candidate is PROBED (`-version`), so a
 * result is a binary that runs and identifies itself as the one asked for;
 * a directory's `ffprobe` never masquerades as `ffmpeg`. Nothing here
 * decides anything: the resolver picks the first candidate while no path is
 * configured, and the Settings UI (roadmap 4.1) lists them.
 *
 * @param options - Platform, environment, and the test seams.
 * @returns Per binary, the candidates that answered, best location first.
 * @example
 * ```ts
 * const found = await detectSystem();
 * found.ffmpeg[0]; // { path: '/opt/homebrew/bin/ffmpeg', version: '9.0.1' }
 * ```
 */
export async function detectSystem(
  options: DetectSystemOptions = {}
): Promise<SystemDetection> {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const probe = options.probe ?? probeBinaryVersion;
  const { signal } = options;
  const directories =
    options.directories ?? systemBinaryDirectories(platform, env);

  const candidates: Record<BinaryName, string[]> = { ffmpeg: [], ffprobe: [] };
  const addCandidate = (name: BinaryName, candidate: string): void => {
    if (candidates[name].includes(candidate)) return;
    candidates[name].push(candidate);
  };
  const addLookupResults = (paths: readonly string[]): void => {
    for (const found of paths) {
      const base = path
        .basename(found)
        .replace(/\.exe$/i, '')
        .toLowerCase();
      if (!isBinaryName(base)) continue;
      addCandidate(base, found);
    }
  };

  for (const name of BINARY_NAMES) {
    for (const directory of directories) {
      const candidate = path.join(directory, executableName(name, platform));
      if (!(await isExecutable(candidate))) continue;
      addCandidate(name, candidate);
    }
  }

  if (platform === 'win32') {
    for (const name of BINARY_NAMES) {
      addLookupResults(await lookupPaths('where.exe', [name], signal));
    }
  } else if (
    (options.shellLookup ?? true) &&
    BINARY_NAMES.some((name) => candidates[name].length === 0)
  ) {
    addLookupResults(await loginShellLookup(env, signal));
  }

  const [ffmpeg, ffprobe] = await Promise.all(
    BINARY_NAMES.map((name) =>
      probeCandidates(name, candidates[name], probe, signal)
    )
  );
  const found: SystemDetection = {
    ffmpeg: ffmpeg ?? [],
    ffprobe: ffprobe ?? [],
  };
  for (const name of BINARY_NAMES) {
    const binaries = found[name]
      .map((binary) => `${binary.path} (${binary.version})`)
      .join(', ');
    log.debug(
      binaries === ''
        ? `Detection found no ${name}`
        : `Detection found ${name}: ${binaries}`
    );
  }
  return found;
}
