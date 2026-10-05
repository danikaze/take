import { chmod, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { createTempDir } from './temp-dir';

/**
 * Creates a temp directory for fake binaries, in the run's temp folder
 * (deleted when the run ends — see `createTempDir`).
 *
 * @returns The new directory's absolute path.
 */
export function createBinaryDirectory(): Promise<string> {
  return createTempDir('fake-bin');
}

/**
 * Writes an executable shell script at `<directory>/<fileName>` that ignores
 * its arguments and prints `banner` — a stand-in for `ffmpeg -version` that
 * the probe and detection tests can point at. POSIX only (a `#!/bin/sh`
 * script); callers skip on Windows.
 *
 * @param directory - Where to write it (see {@link createBinaryDirectory}).
 * @param fileName - The executable's name (`ffmpeg`, or anything else to
 *   prove the name is read from the banner).
 * @param banner - What it prints to stdout (`ffmpeg version 9.0.1-test …`).
 * @param exitCode - Its exit code. Defaults to `0`.
 * @returns The script's absolute path.
 */
export async function createFakeBinary(
  directory: string,
  fileName: string,
  banner: string,
  exitCode = 0
): Promise<string> {
  const filePath = path.join(directory, fileName);
  await writeFile(
    filePath,
    `#!/bin/sh\nprintf '%s\\n' ${shellQuote(banner)}\nexit ${exitCode}\n`
  );
  await chmod(filePath, 0o755);
  return filePath;
}

/**
 * Writes an executable shell script at `<directory>/<fileName>` that ignores
 * its arguments and prints the CONTENT of `printedFile` — a stand-in for
 * `ffprobe … -show_streams` replaying a captured fixture. POSIX only.
 *
 * @param directory - Where to write it (see {@link createBinaryDirectory}).
 * @param fileName - The executable's name.
 * @param printedFile - Absolute path of the file whose content it prints.
 * @param exitCode - Its exit code. Defaults to `0`.
 * @returns The script's absolute path.
 */
export async function createFakeBinaryPrintingFile(
  directory: string,
  fileName: string,
  printedFile: string,
  exitCode = 0
): Promise<string> {
  const filePath = path.join(directory, fileName);
  await writeFile(
    filePath,
    `#!/bin/sh\ncat ${shellQuote(printedFile)}\nexit ${exitCode}\n`
  );
  await chmod(filePath, 0o755);
  return filePath;
}

/** Single-quotes a string for `sh`. */
function shellQuote(text: string): string {
  return `'${text.replaceAll("'", `'\\''`)}'`;
}

/** The first banner line ffmpeg 9.0.1 prints, for fixtures. */
export const FFMPEG_BANNER =
  'ffmpeg version 9.0.1-test Copyright (c) 2000-2026 the FFmpeg developers';

/** The first banner line ffprobe 9.0.1 prints, for fixtures. */
export const FFPROBE_BANNER =
  'ffprobe version 9.0.1-test Copyright (c) 2007-2026 the FFmpeg developers';

/**
 * Writes an executable `#!/bin/sh` script at `<directory>/<fileName>` with
 * `body` as its content — the general stand-in behind the ffmpeg fakes, for
 * a test that needs its own behavior (reading stdin, sleeping). POSIX only.
 *
 * @param directory - Where to write it (see {@link createBinaryDirectory}).
 * @param fileName - The executable's name.
 * @param body - The script's lines after the shebang.
 * @returns The script's absolute path.
 */
export async function createFakeScript(
  directory: string,
  fileName: string,
  body: string
): Promise<string> {
  const filePath = path.join(directory, fileName);
  await writeFile(filePath, `#!/bin/sh\n${body}\n`);
  await chmod(filePath, 0o755);
  return filePath;
}

/** Options of {@link createFakeFfmpeg}. */
export type FakeFfmpegOptions = {
  /** A captured `-progress` stream to print to stdout, line by line. */
  progressFile?: string;
  /** Lines to print to stderr (ffmpeg's log). */
  stderr?: readonly string[];
  /** Print every argument received to stderr, one per line, before anything else. */
  echoArgs?: boolean;
  /**
   * The directory the run's outputs live in: every argument under it is
   * treated as an output and written with `content` — wherever the outputs
   * sit among the arguments.
   */
  outputDirectory?: string;
  /** What each output is filled with. Defaults to a short marker. */
  content?: string;
  /** The exit code. Defaults to `0`. */
  exitCode?: number;
};

/**
 * Writes an executable shell script standing in for `ffmpeg` on a RUN
 * (`executeRun`): it can echo its arguments, replay a captured progress
 * stream on stdout, print a log to stderr, write the outputs it finds among
 * its arguments, and exit with a chosen code. POSIX only.
 *
 * @param directory - Where to write it (see {@link createBinaryDirectory}).
 * @param fileName - The executable's name.
 * @param options - What it does (see {@link FakeFfmpegOptions}).
 * @returns The script's absolute path.
 */
export function createFakeFfmpeg(
  directory: string,
  fileName: string,
  options: FakeFfmpegOptions = {}
): Promise<string> {
  const lines: string[] = [];
  if (options.echoArgs) {
    lines.push(`printf '%s\\n' "$@" >&2`);
  }
  if (options.progressFile !== undefined) {
    lines.push(`cat ${shellQuote(options.progressFile)}`);
  }
  for (const line of options.stderr ?? []) {
    lines.push(`printf '%s\\n' ${shellQuote(line)} >&2`);
  }
  if (options.outputDirectory !== undefined) {
    lines.push(
      'for arg in "$@"; do',
      `  case "$arg" in ${shellQuote(options.outputDirectory)}/*) printf '%s' ${shellQuote(options.content ?? 'output')} > "$arg";; esac`,
      'done'
    );
  }
  lines.push(`exit ${options.exitCode ?? 0}`);
  return createFakeScript(directory, fileName, lines.join('\n'));
}
